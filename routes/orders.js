const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const { syncOrderToSheet } = require('../config/sheets');
const { printToKitchen } = require('./printers'); // Helper exported from printers.js

// Get all orders
router.get('/', async (req, res) => {
    try {
        const orders = await Order.find().sort({ timestamp: -1 });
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
            if (!item.name || !item.type) {
                const menuInfo = await MenuItem.findById(item.menuItemId);
                if (menuInfo) {
                    item.name = menuInfo.name;
                    item.type = menuInfo.type;
                    item.price = menuInfo.price;
                }
            }
        }

        // --- MERGE LOGIC FOR DELIVERY ORDERS ---
        // If this is a delivery/client order, try to find an OPEN pending order for this client
        if (orderData.type === 'delivery' && orderData.status === 'pending') {
            const clientPhone = orderData.clientInfo?.phone;

            if (clientPhone) {
                const existingOrder = await Order.findOne({
                    status: 'pending',
                    type: 'delivery',
                    'clientInfo.phone': clientPhone
                });

                if (existingOrder) {
                    console.log(`[Order Merge] Found existing pending order #${existingOrder.ticketNumber} for client ${clientPhone}. Merging items...`);

                    // Merge items
                    // We need to be smart: if item exists (same ID & preferences), increment quantity?
                    // For simplicity, we'll just push new items. Grouping can happen on UI or deep logic.
                    // But duplicates might annoy. Let's try to group exact matches.

                    const newItems = [...existingOrder.items];

                    for (const newItem of orderData.items) {
                        const existingItemIndex = newItems.findIndex(i =>
                            i.menuItemId === newItem.menuItemId &&
                            JSON.stringify(i.selectedAddons) === JSON.stringify(newItem.selectedAddons) &&
                            JSON.stringify(i.paidAddons) === JSON.stringify(newItem.paidAddons) &&
                            i.breadType === newItem.breadType
                        );

                        if (existingItemIndex > -1) {
                            newItems[existingItemIndex].quantity += newItem.quantity;
                        } else {
                            newItems.push(newItem);
                        }
                    }

                    existingOrder.items = newItems;
                    existingOrder.total += orderData.total; // Approximate, ideally recalculate

                    // Recalculate Total exactly to be safe
                    // existingOrder.total = newItems.reduce((sum, item) => sum + (item.price * item.quantity) + extras..., 0);
                    // Since we trust the frontend total for the *new* part, 
                    // and we trust the db for the *old* part, summing them is safe enough for now.
                    // But let's recalculate based on the merged items if we had full pricing logic here.
                    // For now: existing total + new total matches the intent.

                    existingOrder.timestamp = new Date(); // Bump timestamp to show activity

                    const savedOrder = await existingOrder.save();

                    // Notify
                    const io = req.app.get('socketio');
                    if (io) {
                        io.emit('order-updated', savedOrder); // Triggers refresh
                    }

                    return res.status(200).json(savedOrder);
                }
            }
        }

        // --- NEW ORDER LOGIC (If no merge happened) ---

        // Auto-generate ticketNumber if not provided
        if (!orderData.ticketNumber) {
            const lastOrder = await Order.findOne().sort({ timestamp: -1 });
            let nextTicket = 1;
            if (lastOrder && lastOrder.ticketNumber) {
                nextTicket = lastOrder.ticketNumber + 1;
                if (nextTicket > 50) nextTicket = 1;
            }
            orderData.ticketNumber = nextTicket;
        }

        const order = new Order(orderData);
        const newOrder = await order.save();

        // Notify Staff (Cashier/Admin) in Real-time
        const io = req.app.get('socketio');
        if (io) {
            io.emit('order-received', newOrder);
            io.emit('order-updated'); // General update for queues
        }

        // --- AUTOMATIC KITCHEN PRINTING ---
        try {
            const ticketData = {
                items: newOrder.items,
                ticketNumber: newOrder.ticketNumber,
                tableId: newOrder.tableId === 0 ? 'سفري' : newOrder.tableId,
                serveur: newOrder.serveurName
            };
            printToKitchen(ticketData).catch(err => console.error('[Kitchen Print Error]', err));
        } catch (printErr) {
            console.error('[Automatic Printing Trigger Failed]', printErr);
        }

        // Sync to Google Sheet if it's already paid (like takeaway)
        if (newOrder.status === 'paid') {
            await syncOrderToSheet(newOrder);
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

    // Explicitly cast to Number for consistency
    const queryTableId = Number(tableId);

    try {
        let pendingOrders = [];

        // STRATEGY 1: Pay by specific IDs (Most Robust)
        if (orderIds && Array.isArray(orderIds) && orderIds.length > 0) {
            const validIds = orderIds.filter(id => id); // Filter nulls
            console.log(`[Payment] Paying by specific IDs:`, validIds);
            // Ensure we are querying with valid ObjectIds or strings
            pendingOrders = await Order.find({ _id: { $in: validIds } });
        }
        // STRATEGY 2: Pay by Table ID (Legacy/Fallback)
        else {
            console.log(`[Payment] Paying by Table ID: ${queryTableId} (Input: ${tableId}) by ${caissierName}`);
            let query = { status: 'pending' };
            if (queryTableId === 0) {
                query.$or = [{ tableId: 0 }, { tableId: null }];
            } else {
                query.tableId = queryTableId;
            }
            pendingOrders = await Order.find(query);
        }

        console.log(`[Payment] Found ${pendingOrders.length} orders to pay.`);

        if (pendingOrders.length === 0) {
            console.warn(`[Payment Warning] No pending orders found (IDs: ${orderIds || 'N/A'}, Table: ${queryTableId}). likely already paid.`);
            // Return 200 OK to allow frontend to proceed/clear local state
            return res.json({ message: 'No pending orders found, assuming synced.', total: 0 });
        }

        const totalPaid = pendingOrders.reduce((sum, o) => sum + (o.total || 0), 0);

        // Update Global Stats and Item Stats outside the loop
        const SystemStats = require('../models/SystemStats');
        const ItemStats = require('../models/ItemStats');

        // Mark all as paid and update stats
        let updatedCount = 0;
        for (const order of pendingOrders) {
            console.log(`[Payment] Updating Order ID: ${order._id}`);
            // Force status update regardless of current status to ensure 'paid'
            const updatedOrder = await Order.findByIdAndUpdate(
                order._id,
                {
                    $set: {
                        status: 'paid',
                        caissierName: caissierName,
                        paidAt: new Date() // Set payment time
                    }
                },
                { new: true }
            );

            if (updatedOrder) {
                updatedCount++;
                console.log(`[Payment] Order ${order._id} updated to status: ${updatedOrder.status}`);
            } else {
                console.error(`[Payment Error] Failed to findByIdAndUpdate for ${order._id}`);
            }

            // Update Global Stats
            await SystemStats.findOneAndUpdate(
                { id: 'main_stats' },
                { $inc: { totalRevenue: order.total, todayRevenue: order.total, totalOrdersCount: 1 } },
                { upsert: true }
            );

            // Update Item Popularity
            for (const item of order.items) {
                await ItemStats.findOneAndUpdate(
                    { menuItemId: item.menuItemId },
                    { $inc: { totalQuantity: item.quantity, totalRevenue: (item.price * item.quantity) } },
                    { upsert: true, setDefaultsOnInsert: true }
                );
            }

            // Sync to Sheets
            const sheetOrder = order.toObject();
            sheetOrder.status = 'paid';
            sheetOrder.caissierName = caissierName;
            syncOrderToSheet(sheetOrder).catch(err => console.error('[Sheets Sync Error]', err));
        }

        // --- UPDATE TABLE STATUS ---
        // Only if we have a valid table ID and it's not takeaway
        if (queryTableId !== 0 && !isNaN(queryTableId)) {
            const Table = require('../models/Table');
            await Table.findOneAndUpdate({ number: queryTableId }, { status: 'available' });
            console.log(`[Payment] Table ${queryTableId} marked as available`);
        } else {
            console.log(`[Payment] Table 0 (Takeaway) or invalid table ID - skipping table status update`);
        }

        // Notify All
        const io = req.app.get('socketio');
        if (io) {
            console.log('[Payment] Broadcasting updates via Socket.IO');
            io.emit('order-updated');
            io.emit('table-updated');
        }

        console.log(`[Payment Success] Successfully updated ${updatedCount} orders.`);
        res.json({ message: 'Payment processed successfully', total: totalPaid, updatedCount });
    } catch (err) {
        console.error('[Payment Exception]', err);
        res.status(500).json({ message: err.message });
    }
});


// Update order status (e.g., mark as paid)
router.patch('/:id', async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        if (req.body.status) order.status = req.body.status;
        if (req.body.caissierName) order.caissierName = req.body.caissierName;

        const updatedOrder = await order.save();

        // Notify Staff about update
        const io = req.app.get('socketio');
        if (io) {
            io.to('staff').emit('order-updated', updatedOrder);
        }

        if (updatedOrder.status === 'paid') {
            // 1. Background sync to Google Sheets (Permanent Archive)
            syncOrderToSheet(updatedOrder);

            // 2. Update Global Stats in MongoDB (Aggregated data)
            const SystemStats = require('../models/SystemStats');
            const ItemStats = require('../models/ItemStats');

            // Update Total Revenue
            await SystemStats.findOneAndUpdate(
                { id: 'main_stats' },
                { $inc: { totalRevenue: updatedOrder.total, todayRevenue: updatedOrder.total, totalOrdersCount: 1 } },
                { upsert: true }
            );

            // Update Item Popularity
            for (const item of updatedOrder.items) {
                await ItemStats.findOneAndUpdate(
                    { menuItemId: item.menuItemId },
                    { $inc: { totalQuantity: item.quantity, totalRevenue: (item.price * item.quantity) } },
                    { upsert: true }
                );
            }

            // 3. DELETE from MongoDB logic removed to prevent UI sync issues.
            // Old paid orders are cleaned up by the nightly job in index.js.
        }

        res.json(updatedOrder);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Delete an order
router.delete('/:id', async (req, res) => {
    try {
        const order = await Order.findByIdAndDelete(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        // Notify Update to all staff
        const io = req.app.get('socketio');
        if (io) {
            io.emit('order-updated');
        }

        res.json({ message: 'Order deleted successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;
