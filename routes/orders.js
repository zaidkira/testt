const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Order = require('../models/Order');
const StockItem = require('../models/StockItem');
const MenuItem = require('../models/MenuItem');
const Addon = require('../models/Addon');
const { syncOrderToSheet } = require('../config/sheets');
const { printToKitchen } = require('./printers'); // Helper exported from printers.js

// Get all orders (active/today only unless ?all=true)
router.get('/', async (req, res) => {
    try {
        const query = {};
        if (req.query.all !== 'true') {
            query.archived = { $ne: true };
        }

        const orders = await Order.find(query).sort({ timestamp: -1 });
        console.log(`📡 [GET /orders] Found: ${orders.length} orders${req.query.all ? ' (ALL)' : ' (ACTIVE)'}`);
        res.json(orders);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Create a new order
router.post('/', async (req, res) => {
    try {
        const orderData = { ...req.body };

        // Enrich items with names and types
        const MenuItem = require('../models/MenuItem');
        for (let item of orderData.items) {
            const menuInfo = await MenuItem.findById(item.menuItemId);
            if (menuInfo) {
                if (!item.name) item.name = menuInfo.name;
                if (!item.type) item.type = menuInfo.type;
                if (!item.plateType) item.plateType = menuInfo.plateType;
                if (!item.ingredients) {
                    item.ingredients = menuInfo.ingredients || [];
                    console.log(`[Order Enrich] Added ingredients to "${item.name}":`, item.ingredients);
                } else {
                    console.log(`[Order Enrich] Item "${item.name}" already has ingredients:`, item.ingredients);
                }

                // Price validation logic (Admin price as floor, 2000 as cap)
                const basePrice = menuInfo.price;
                const requestedPrice = item.price || basePrice;

                if (requestedPrice >= basePrice && requestedPrice <= 2000) {
                    item.price = requestedPrice;
                } else {
                    item.price = basePrice; // Fallback to admin price if invalid adjustment
                }
            } else {
                console.log(`[Order Enrich] WARNING: Menu item not found for ID: ${item.menuItemId}`);
            }
        }

        // --- MERGE LOGIC FOR DELIVERY & SAFARI ORDERS ---
        if (orderData.status === 'pending') {
            let existingOrder = null;

            if (orderData.type === 'delivery') {
                const clientPhone = orderData.clientInfo?.phone;
                if (clientPhone) {
                    existingOrder = await Order.findOne({
                        status: 'pending',
                        type: 'delivery',
                        'clientInfo.phone': clientPhone,
                        archived: { $ne: true }
                    });
                }
            } else if (orderData.type === 'takeaway' && orderData.tableId >= 101) {
                // Merge for specific Safari slots (Safari 1, 2, 3...)
                existingOrder = await Order.findOne({
                    status: 'pending',
                    type: 'takeaway',
                    tableId: orderData.tableId,
                    archived: { $ne: true }
                });
            } else if (orderData.type === 'dine-in' && orderData.tableId > 0) {
                // Also merge for normal tables
                existingOrder = await Order.findOne({
                    status: 'pending',
                    type: 'dine-in',
                    tableId: orderData.tableId,
                    archived: { $ne: true }
                });
            }

            if (existingOrder) {
                console.log(`[Order Merge] Merging items into existing order #${existingOrder.ticketNumber} for ${orderData.type} ${orderData.tableId}...`);

                // We print ONLY the new items to the kitchen, otherwise they cook everything again
                const itemsToPrint = [...orderData.items];
                const newItems = [...existingOrder.items];

                // Merge helper: sort identifiers for safe comparison
                const sortAddons = (arr) => [...(arr || [])].sort();

                for (const newItem of orderData.items) {
                    const existingItemIndex = newItems.findIndex(i =>
                        i.menuItemId === newItem.menuItemId &&
                        JSON.stringify(sortAddons(i.selectedAddons)) === JSON.stringify(sortAddons(newItem.selectedAddons)) &&
                        JSON.stringify(sortAddons(i.paidAddons)) === JSON.stringify(sortAddons(newItem.paidAddons)) &&
                        i.breadType === newItem.breadType &&
                        (i.notes || '') === (newItem.notes || '')
                    );

                    if (existingItemIndex > -1) {
                        newItems[existingItemIndex].quantity += newItem.quantity;
                    } else {
                        newItems.push(newItem);
                    }
                }

                existingOrder.items = newItems;
                existingOrder.total += orderData.total;
                existingOrder.notes = (existingOrder.notes || '') + (orderData.notes ? ` | ${orderData.notes}` : '');
                // DEDUCT STOCK
                updateInventoryForOrder(itemsToPrint, []).catch(err => console.error('[Stock Deduction Async Error]', err));

                // Recalculate total for safety using our robust helper
                existingOrder.total = await calculateTotalForItems(existingOrder.items);
                const savedOrder = await existingOrder.save();

                // Real-time updates
                const io = req.app.get('socketio');
                if (io) {
                    io.emit('order-updated', savedOrder);
                    io.emit('order-received', savedOrder); // Triggers cashier alert
                }

                // --- AUTOMATIC KITCHEN PRINTING (MERGE) ---
                try {
                    let displayTable = savedOrder.tableId;
                    if (savedOrder.tableId === 0) {
                        displayTable = savedOrder.type === 'delivery' ? 'DELIVERY' : 'TAKEAWAY';
                    } else if (savedOrder.tableId >= 101) {
                        displayTable = `SAFARI ${savedOrder.tableId - 100}`;
                    }

                    const printableItems = itemsToPrint.filter(i => {
                        const t = (i.type || '').toLowerCase();
                        return t !== 'drink' && t !== 'boisson';
                    });

                    if (printableItems.length > 0) {
                        const ticketData = {
                            items: printableItems, // Only new printable items!
                            ticketNumber: savedOrder.ticketNumber,
                            tableId: displayTable,
                            serveur: savedOrder.serveurName,
                            type: savedOrder.type,
                            notes: orderData.notes, // Use NEW notes for this specific addition
                            title: "*** إضافة (SUITE) ***"
                        };
                        printToKitchen({ ...ticketData, req }).catch(err => console.error('[Kitchen Print Merge Error]', err));
                    }
                } catch (printErr) {
                    console.error('[Merge Printing Trigger Failed]', printErr);
                }

                return res.status(200).json(savedOrder);
            }
        }

        // --- NEW ORDER LOGIC (If no merge happened) ---

        // Auto-generate ticketNumber if not provided
        if (!orderData.ticketNumber) {
            const lastOrder = await Order.findOne().sort({ timestamp: -1 });
            let nextTicket = 1;
            if (lastOrder && lastOrder.ticketNumber) {
                nextTicket = lastOrder.ticketNumber + 1;
            }
            orderData.ticketNumber = nextTicket;
        }

        if (orderData.tableId !== undefined) {
            orderData.tableId = Number(orderData.tableId);
        }

        // Debug: Log notes
        console.log(`[Order Create] Order notes: "${orderData.notes || 'NONE'}"`);
        orderData.items.forEach((item, idx) => {
            if (item.notes) {
                console.log(`[Order Create] Item ${idx} (${item.name}) has note: "${item.notes}"`);
            }
        });

        // Recalculate total for safety before saving
        orderData.total = orderData.items.reduce((sum, i) => sum + (i.price * i.quantity), 0);

        const order = new Order(orderData);
        const newOrder = await order.save();

        // DEDUCT STOCK
        updateInventoryForOrder(newOrder.items, []).catch(err => console.error('[Stock Deduction Async Error]', err));

        // --- UPDATE TABLE STATUS TO OCCUPIED ---
        if (newOrder.tableId !== 0 && !isNaN(newOrder.tableId) && newOrder.status === 'pending') {
            const Table = require('../models/Table');
            await Table.findOneAndUpdate({ number: newOrder.tableId }, { status: 'occupied' });
            console.log(`[Order] Table ${newOrder.tableId} marked as occupied`);

            const io = req.app.get('socketio');
            if (io) {
                io.emit('table-updated');
            }
        }

        // Notify Staff (Cashier/Admin) in Real-time
        const io = req.app.get('socketio');
        if (io) {
            io.emit('order-received', newOrder);
            io.emit('order-updated'); // General update for queues
        }

        // --- AUTOMATIC KITCHEN PRINTING ---
        if (newOrder.status === 'pending') {
            try {
                let displayTable = newOrder.tableId;
                if (newOrder.tableId === 0) {
                    displayTable = newOrder.type === 'delivery' ? 'DELIVERY' : 'TAKEAWAY';
                } else if (newOrder.tableId >= 101) {
                    displayTable = `SAFARI ${newOrder.tableId - 100}`;
                }

                const printableItems = newOrder.items.filter(i => {
                    const t = (i.type || '').toLowerCase();
                    return t !== 'drink' && t !== 'boisson';
                });

                if (printableItems.length > 0) {
                    const ticketData = {
                        items: printableItems,
                        ticketNumber: newOrder.ticketNumber,
                        tableId: displayTable,
                        serveur: newOrder.serveurName,
                        type: newOrder.type,
                        clientName: newOrder.clientInfo?.name,
                        clientPhone: newOrder.clientInfo?.phone,
                        clientAddress: newOrder.clientInfo?.address,
                        notes: newOrder.notes
                    };
                    printToKitchen({ ...ticketData, req }).catch(err => console.error('[Kitchen Print Error]', err));
                }
            } catch (printErr) {
                console.error('[Automatic Printing Trigger Failed]', printErr);
            }
        }

        // Sync to Google Sheet if it's already paid (like takeaway)
        if (newOrder.status === 'paid') {
            syncOrderToSheet(newOrder).catch(err => console.error('[Sheets Sync Error]', err));
        }

        res.status(201).json(newOrder);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Process payment for a whole table or specific orders
router.post('/payment', async (req, res) => {
    let { tableId, caissierName, orderIds } = req.body;
    console.log(`[Payment Request] Body:`, req.body);

    const queryTableId = Number(tableId);

    try {
        let pendingOrders = [];

        // STRATEGY 1: Pay by specific IDs
        if (orderIds && Array.isArray(orderIds) && orderIds.length > 0) {
            const validIds = orderIds.filter(id => id);
            pendingOrders = await Order.find({ _id: { $in: validIds } });
        }
        // STRATEGY 2: Pay by Table ID (Fallback)
        else {
            let query = { status: 'pending' };
            if (queryTableId === 0) {
                query.$or = [{ tableId: 0 }, { tableId: null }];
            } else {
                query.tableId = queryTableId;
            }
            pendingOrders = await Order.find(query);
        }

        if (pendingOrders.length === 0) {
            return res.json({ message: 'No pending orders found.', total: 0 });
        }

        const totalPaid = pendingOrders.reduce((sum, o) => {
            const verifiedOrderTotal = o.items.reduce((iSum, i) => iSum + ((i.price || 0) * (i.quantity || 1)), 0);
            return sum + verifiedOrderTotal;
        }, 0);
        const paidAt = new Date();
        const orderIdsToUpdate = pendingOrders.map(o => o._id);

        console.log(`[Payment] Recalculated total for ${pendingOrders.length} orders: ${totalPaid} DZ`);

        // 1. Bulk Update Orders to Paid
        await Order.updateMany(
            { _id: { $in: orderIdsToUpdate } },
            {
                $set: {
                    status: 'paid',
                    caissierName: caissierName,
                    paidAt: paidAt,
                    archived: false
                }
            }
        );

        // 2. Update Global Stats (Single Atomic Operation)
        const SystemStats = require('../models/SystemStats');
        await SystemStats.findOneAndUpdate(
            { id: 'main_stats' },
            {
                $inc: {
                    totalRevenue: totalPaid,
                    todayRevenue: totalPaid,
                    totalOrdersCount: pendingOrders.length
                }
            },
            { upsert: true }
        );

        // 3. Update Item Popularity (Bulk logic)
        const ItemStats = require('../models/ItemStats');
        for (const order of pendingOrders) {
            for (const item of order.items) {
                await ItemStats.findOneAndUpdate(
                    { menuItemId: item.menuItemId },
                    {
                        $inc: {
                            totalQuantity: Number(item.quantity) || 0,
                            totalRevenue: (Number(item.price) || 0) * (Number(item.quantity) || 0)
                        }
                    },
                    { upsert: true, setDefaultsOnInsert: true }
                );
            }

            // Sync to Sheets in background
            const sheetOrder = order.toObject();
            sheetOrder.status = 'paid';
            sheetOrder.caissierName = caissierName;
            sheetOrder.paidAt = paidAt; // Set correct date
            syncOrderToSheet(sheetOrder).catch(err => console.error('[Sheets Sync Error]', err));
        }

        // --- UPDATE TABLE STATUS ---
        if (queryTableId !== 0 && !isNaN(queryTableId)) {
            const Table = require('../models/Table');
            const remainingOrders = await Order.countDocuments({ tableId: queryTableId, status: 'pending', archived: { $ne: true } });
            if (remainingOrders === 0) {
                await Table.findOneAndUpdate({ number: queryTableId }, { status: 'available' });
                console.log(`[Payment] Table ${queryTableId} marked as available.`);
            }
        }

        // Notify All
        const io = req.app.get('socketio');
        if (io) {
            io.emit('order-updated');
            io.emit('table-updated');
            io.emit('stats-updated'); // Trigger immediate stats refresh
        }

        res.json({
            message: 'Payment processed successfully',
            total: totalPaid,
            updatedCount: pendingOrders.length,
            paidOrderIds: orderIdsToUpdate,
            paidAt: paidAt
        });
    } catch (err) {
        console.error('[Payment Exception]', err);
        res.status(500).json({ message: err.message });
    }
});


// Update order status (e.g., mark as paid)
router.patch('/:id', async (req, res) => {
    try {
        const order = await Order.findOne({ _id: req.params.id, archived: { $ne: true } });
        if (!order) return res.status(404).json({ message: 'Order not found' });

        const oldItems = JSON.parse(JSON.stringify(order.items));
        const previousStatus = order.status;
        const previousItemsCount = order.items.length;

        if (req.body.status) order.status = req.body.status;
        if (req.body.caissierName) order.caissierName = req.body.caissierName;

        // Handle items update and tracking
        if (req.body.items) {
            if (req.body.items.length < previousItemsCount) {
                // Find removed item for logging
                const removedItem = oldItems.find(oldI => !req.body.items.some(newI => newI._id === oldI._id || (newI.tempId && newI.tempId === oldI.tempId)));
                if (removedItem) {
                    order.modifications.push({
                        type: 'remove',
                        itemName: removedItem.name,
                        user: req.body.caissierName || 'System',
                        timestamp: new Date()
                    });
                }
            }
            order.items = req.body.items;
        }

        // Recalculate total on every update for consistency
        order.total = order.items.reduce((sum, i) => sum + (i.price * i.quantity), 0);
        if (req.body.status === 'cancelled' && previousStatus !== 'cancelled') {
            // Re-add stock if cancelled
            updateInventoryForOrder([], order.items).catch(e => console.error('Stock re-add failed:', e));
        } else if (req.body.items) {
            // Deduct Delta
            updateInventoryForOrder(order.items, oldItems).catch(e => console.error('Stock delta update failed:', e));
        }

        const updatedOrder = await order.save();

        // Notify Staff about update
        const io = req.app.get('socketio');
        if (io) {
            io.emit('order-updated', updatedOrder); // Emit to everyone for real-time sync
        }

        // --- AUTOMATIC KITCHEN PRINTING & TABLE UPDATES ---
        if (updatedOrder.status === 'pending') {
            try {
                let displayTable = updatedOrder.tableId;
                if (updatedOrder.tableId === 0) {
                    displayTable = updatedOrder.type === 'delivery' ? 'DELIVERY' : 'TAKEAWAY';
                } else if (updatedOrder.tableId >= 101) {
                    displayTable = `SAFARI ${updatedOrder.tableId - 100}`;
                }

                let itemsToPrint = [];
                let isAddition = false;
                let isModification = false;

                // Case A: Just promoted to pending (e.g. from draft)
                if (previousStatus !== 'pending') {
                    itemsToPrint = updatedOrder.items;
                    console.log(`[Update Print] Order promoted to pending. Printing ALL ${itemsToPrint.length} items.`);
                }
                // Case B: Already pending, but items were added
                else if (updatedOrder.items.length > previousItemsCount) {
                    itemsToPrint = updatedOrder.items.slice(previousItemsCount);
                    isAddition = true;
                    console.log(`[Update Print] Printing ${itemsToPrint.length} new items only.`);
                }
                // Case C: Items might have been modified (same count)
                else if (updatedOrder.items.length === previousItemsCount) {
                    // Detect which item was changed
                    itemsToPrint = updatedOrder.items.filter((item, idx) => {
                        const prev = order.items[idx];
                        if (!prev) return true;

                        // Compare key fields to see if kitchen needs to re-cook or change anything
                        // User Request: "ida dert edit ydir print ll edit brk" (print ONLY the edited item)
                        const isDifferent = item.name !== prev.name ||
                            item.quantity !== prev.quantity ||
                            item.breadType !== prev.breadType ||
                            item.notes !== prev.notes ||
                            JSON.stringify(item.selectedAddons) !== JSON.stringify(prev.selectedAddons);

                        return isDifferent;
                    });

                    if (itemsToPrint.length > 0) {
                        isModification = true;
                        console.log(`[Update Print] Detected ${itemsToPrint.length} modified items. Printing modification ticket.`);
                    }
                }

                // Filter out drinks explicitly here too.
                // But for "added items", we want to ensure we don't accidentally start a print job if only drinks were added.
                const printableItems = itemsToPrint.filter(i => {
                    const t = (i.type || '').toLowerCase();
                    return t !== 'drink' && t !== 'boisson';
                });

                if (printableItems.length > 0) {
                    const ticketData = {
                        items: printableItems, // Send only filtered printable items
                        ticketNumber: updatedOrder.ticketNumber,
                        tableId: displayTable,
                        serveur: updatedOrder.serveurName,
                        type: updatedOrder.type,
                        clientName: updatedOrder.clientInfo?.name,
                        clientPhone: updatedOrder.clientInfo?.phone,
                        clientAddress: updatedOrder.clientInfo?.address,
                        notes: updatedOrder.notes,
                        title: isAddition ? "*** إضافة (SUITE) ***" : (isModification ? "*** تعديل (MODIF) ***" : undefined)
                    };
                    printToKitchen({ ...ticketData, req }).catch(err => console.error('[Kitchen Print Error]', err));
                } else {
                    console.log('[Update Print] No new, modified or promoted items to print.');
                }
            } catch (printErr) {
                console.error('[Automatic Printing Trigger Failed]', printErr);
            }

            // Update Table Status to occupied
            if (updatedOrder.tableId !== 0 && !isNaN(updatedOrder.tableId)) {
                const Table = require('../models/Table');
                await Table.findOneAndUpdate({ number: updatedOrder.tableId }, { status: 'occupied' });
                if (io) io.emit('table-updated');
            }
        }

        if (updatedOrder.status === 'paid') {
            // 1. Update Table Status if needed
            if (updatedOrder.tableId && updatedOrder.tableId !== 0) {
                const Table = require('../models/Table');
                const remainingOrders = await Order.countDocuments({ tableId: updatedOrder.tableId, status: 'pending' });
                if (remainingOrders === 0) {
                    await Table.findOneAndUpdate({ number: updatedOrder.tableId }, { status: 'available' });
                    console.log(`[Update] Table ${updatedOrder.tableId} marked as available`);
                    // Notify about table update
                    if (io) io.emit('table-updated');
                }
            }

            // 2. Background sync to Google Sheets (Permanent Archive)
            syncOrderToSheet(updatedOrder).catch(err => console.error('[Sheets Sync Error]', err));

            // 3. Update Global Stats in MongoDB (Aggregated data)
            const SystemStats = require('../models/SystemStats');
            const ItemStats = require('../models/ItemStats');

            // Update Total Revenue
            await SystemStats.findOneAndUpdate(
                { id: 'main_stats' },
                { $inc: { totalRevenue: Number(updatedOrder.total) || 0, todayRevenue: Number(updatedOrder.total) || 0, totalOrdersCount: 1 } },
                { upsert: true }
            );

            // Update Item Popularity
            for (const item of updatedOrder.items) {
                await ItemStats.findOneAndUpdate(
                    { menuItemId: item.menuItemId },
                    { $inc: { totalQuantity: Number(item.quantity) || 0, totalRevenue: (Number(item.price) || 0) * (Number(item.quantity) || 0) } },
                    { upsert: true }
                );
            }
        }

        res.json(updatedOrder);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Delete an order
router.delete('/:id', async (req, res) => {
    try {
        // Find FIRST before deleting to get the items for printing
        const order = await Order.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        // --- PRINT CANCELLATION TICKET TO KITCHEN ---
        // Only print if it was still pending (kitchen might be working on it)
        if (order.status === 'pending') {
            try {
                let displayTable = order.tableId;
                if (order.tableId === 0) {
                    displayTable = order.type === 'delivery' ? 'DELIVERY' : 'TAKEAWAY';
                } else if (order.tableId >= 101) {
                    displayTable = `SAFARI ${order.tableId - 100}`;
                }

                // Filter out drinks (using same logic as before to not spam bar/kitchen if unnecessary)
                // Or maybe for cancellation we want to cancel drinks too? 
                // User requirement: "if i oerder shawarma or sandawitch and i delet it... send another tiket... that order is deleted"
                // Usually kitchen needs to know.
                const itemsToCancel = order.items.filter(i => {
                    const t = (i.type || '').toLowerCase();
                    return t !== 'drink' && t !== 'boisson';
                });

                if (itemsToCancel.length > 0) {
                    const ticketData = {
                        items: itemsToCancel,
                        ticketNumber: order.ticketNumber,
                        tableId: displayTable,
                        serveur: order.serveurName,
                        type: order.type,
                        clientName: order.clientInfo?.name,
                        notes: `*** ANNULATION COMPLETE ***\n${order.notes || ''}`,
                        title: "!!! ANNULATION (CANCEL) !!!" // Strong Title
                    };
                    printToKitchen({ ...ticketData, req }).catch(err => console.error('[Kitchen Print Cancel Error]', err));
                }
            } catch (printErr) {
                console.error('[Cancellation Printing Failed]', printErr);
            }
        }

        // Now actually delete
        await Order.findByIdAndDelete(req.params.id);

        // Check if table should become available
        if (order.tableId && order.tableId !== 0) {
            const Table = require('../models/Table');
            const remainingOrders = await Order.countDocuments({ tableId: order.tableId, status: 'pending', archived: { $ne: true } });
            if (remainingOrders === 0) {
                await Table.findOneAndUpdate({ number: order.tableId }, { status: 'available' });
            }
        }

        // Notify Update to all staff
        const io = req.app.get('socketio');
        if (io) {
            io.emit('order-updated');
            io.emit('table-updated');
        }

        res.json({ message: 'Order deleted and cancellation sent to kitchen' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

router.delete('/actions/delete-all', async (req, res) => {
    try {
        await Order.deleteMany({});

        // Also clean up table statuses
        const Table = require('../models/Table');
        await Table.updateMany({}, { status: 'available' });

        // Notify Update
        const io = req.app.get('socketio');
        if (io) {
            io.emit('order-updated');
            io.emit('table-updated');
        }

        res.json({ message: 'All orders deleted successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

/**
 * Core Logic for Ingredient Management and "S7a7" calculations.
 * Calculates material usage for a set of items.
 */
async function calculateUsage(items) {
    const usage = {}; // stockItem._id (string) -> total amount used (number)

    // IDs used for generic mix/drink - not real DB entries, skip MenuItem lookup for these
    const GENERIC_IDS = ['000000000000000000000001', '000000000000000000000002'];

    for (const item of items) {
        if (!item.menuItemId) continue;

        // 1. Fetch MenuItem Recipe (skip generic placeholders)
        if (!GENERIC_IDS.includes(item.menuItemId) && mongoose.Types.ObjectId.isValid(item.menuItemId)) {
            const menuInfo = await MenuItem.findById(item.menuItemId).populate('recipe.stockItem');
            if (menuInfo && menuInfo.recipe) {
                for (const r of menuInfo.recipe) {
                    if (r.stockItem && r.amount > 0) {
                        const sid = r.stockItem._id.toString();
                        usage[sid] = (usage[sid] || 0) + (r.amount * (item.quantity || 1));
                    }
                }
            }
        }

        // 2. Fetch Addons Recipes
        // Handle both old paidAddons array and new paidAddonsWithQty map
        const freeAddonRefs = item.selectedAddons || [];
        const oldPaidAddonRefs = item.paidAddons || [];

        // Build a combined list: { ref, qty }
        const addonList = [
            ...freeAddonRefs.map(ref => ({ ref, qty: 1 })),
            ...oldPaidAddonRefs.map(ref => ({ ref, qty: 1 })),
        ];

        // Handle new paidAddonsWithQty format
        if (item.paidAddonsWithQty && typeof item.paidAddonsWithQty === 'object') {
            const entries = Object.entries(item.paidAddonsWithQty);
            for (const [addonRef, qty] of entries) {
                addonList.push({ ref: addonRef, qty: Number(qty) || 1 });
            }
        }

        for (const { ref: addonRef, qty: addonQty } of addonList) {
            let addonInfo = null;
            if (mongoose.Types.ObjectId.isValid(addonRef)) {
                addonInfo = await Addon.findById(addonRef).populate('recipe.stockItem');
            } else {
                addonInfo = await Addon.findOne({ name: addonRef }).populate('recipe.stockItem');
            }

            if (addonInfo && addonInfo.recipe) {
                for (const r of addonInfo.recipe) {
                    if (r.stockItem && r.amount > 0) {
                        const sid = r.stockItem._id.toString();
                        usage[sid] = (usage[sid] || 0) + (r.amount * addonQty * (item.quantity || 1));
                    }
                }
            }
        }

        // 3. Handle Custom Ingredients (Manual Inventory Additions from Mix builder)
        if (item.customIngredients && Array.isArray(item.customIngredients)) {
            for (const ci of item.customIngredients) {
                // Find stock item by name
                const stockItem = await StockItem.findOne({ name: ci.name });
                if (stockItem) {
                    const sid = stockItem._id.toString();
                    // Formula: unit amount * item quantity
                    usage[sid] = (usage[sid] || 0) + (ci.quantity * (item.quantity || 1));
                    console.log(`[Order Usage] Custom ingredient: ${ci.name} x${ci.quantity} (order qty: ${item.quantity})`);
                }
            }
        }
    }
    return usage;
}

/**
 * Adjusts inventory based on order changes.
 * @param {Array} newItems - Current state of items
 * @param {Array} oldItems - Previous state of items (empty for new order)
 */
async function updateInventoryForOrder(newItems, oldItems = []) {
    try {
        const after = await calculateUsage(newItems);
        const before = await calculateUsage(oldItems);

        // Calculate Delta (New - Old)
        const keys = new Set([...Object.keys(after), ...Object.keys(before)]);
        const delta = {};
        for (const k of keys) {
            delta[k] = (after[k] || 0) - (before[k] || 0);
        }

        // Apply Delta to DB
        for (const [stockId, change] of Object.entries(delta)) {
            if (change !== 0) {
                await StockItem.findByIdAndUpdate(stockId, {
                    $inc: { quantity: -change }
                });
                console.log(`[InventorySync] id:${stockId} delta:${change} (newVal will be decreased by delta)`);
            }
        }
    } catch (err) {
        console.error('[InventorySync Error]', err);
    }
}

/**
 * Calculates the total price for a set of items, including addons and custom ingredients.
 */
async function calculateTotalForItems(items) {
    try {
        const allAddons = await Addon.find();
        const addonMap = new Map();
        allAddons.forEach(a => {
            addonMap.set(a._id.toString(), a.price);
            if (a.id) addonMap.set(a.id, a.price);
        });

        let total = 0;
        for (const item of items) {
            let basePrice = item.price || 0;
            let addonsPrice = 0;

            // 1. Paid Addons (logic consistent with printers.js)
            if (item.paidAddonsWithQty) {
                const entries = item.paidAddonsWithQty.entries ? Array.from(item.paidAddonsWithQty.entries()) : Object.entries(item.paidAddonsWithQty);
                for (const [id, qty] of entries) {
                    addonsPrice += (addonMap.get(id) || 0) * (Number(qty) || 0);
                }
            } else if (item.paidAddons) {
                for (const id of item.paidAddons) {
                    addonsPrice += (addonMap.get(id) || 0);
                }
            }

            // 2. Custom Ingredients
            if (item.customIngredients && Array.isArray(item.customIngredients)) {
                for (const ci of item.customIngredients) {
                    addonsPrice += (Number(ci.price) || 0) * (Number(ci.quantity) || 0);
                }
            }

            total += (basePrice + addonsPrice) * (item.quantity || 1);
        }
        return total;
    } catch (err) {
        console.error('[calculateTotalForItems Error]', err);
        return 0; // Fallback
    }
}

module.exports = router;
