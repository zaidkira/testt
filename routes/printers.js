const express = require('express');
const router = express.Router();
const net = require('net');
const iconv = require('iconv-lite');
const Printer = require('../models/Printer');
const Addon = require('../models/Addon');
const fs = require('fs');
const path = require('path');
const { translateText } = require('../utils/translator');

// ... (existing imports/setup)

// Hardware-Level Execution: Connects to the device via TCP and sends ESC/POS data
async function executeDirectPrint(printer, data) {
    return new Promise((resolve, reject) => {
        const client = new net.Socket();
        client.setTimeout(4000);

        client.connect(printer.port, printer.ip, () => {
            try {
                // Initialize & Set French Page
                client.write('\x1B\x40\x1B\x74\x02');

                // Open Cash Drawer Command if requested
                if (data.openDrawer) {
                    client.write('\x1B\x70\x00\x19\xFA');
                    if (data.onlyDrawer) {
                        client.end();
                        return resolve();
                    }
                }

                // Helper to detect Arabic
                const isArabic = (text) => /[\u0600-\u06FF]/.test(text);

                const writeText = (t = "", addNewLine = true) => {
                    let textToPrint = translateText(t);
                    if (addNewLine) textToPrint += "\n";

                    if (isArabic(textToPrint)) {
                        try {
                            // 1. Switch to PC864 (Arabic)
                            client.write(Buffer.from([0x1B, 0x74, 0x16]));
                            client.write(iconv.encode(textToPrint, 'ibm864'));
                            // 2. Switch back to PC850
                            client.write(Buffer.from([0x1B, 0x74, 0x02]));
                        } catch (e) {
                            console.error("Arabic printing error:", e);
                            client.write(iconv.encode(textToPrint, 'cp850'));
                        }
                    } else {
                        client.write(iconv.encode(textToPrint, 'cp850'));
                    }
                };

                const line = (t = "") => writeText(t, true);

                const center = () => client.write('\x1B\x61\x01');
                const left = () => client.write('\x1B\x61\x00');
                const bold = (on) => client.write(on ? '\x1B\x45\x01' : '\x1B\x45\x00');
                const big = (on) => client.write(on ? '\x1D\x21\x11' : '\x1D\x21\x00');
                const inverse = (on) => client.write(on ? '\x1D\x42\x01' : '\x1D\x42\x00');

                const isK = !data.isInvoice;

                center();
                if (!isK) {
                    // Try to print stored logo (Command: FS p 1 0)
                    client.write('\x1C\x70\x01\x00');
                    big(true); line("GOMBITA FOOD"); big(false);
                    line("--------------------------------");
                    bold(true); line(data.title || "TICKET"); bold(false);
                } else {
                    // Make kitchen title ABSOLUTELY MASSIVE (Inverse + Bold + Huge)
                    center();
                    line("################################");
                    line("###  !!! ANNULATION !!!      ###");
                    line("################################");
                    inverse(true);
                    bold(true);
                    // Use a combination of size commands for max compatibility
                    client.write('\x1D\x21\x33'); // 4x size
                    line(`\n ${data.title || "CUISINE"} \n`);
                    client.write('\x1D\x21\x00'); // Reset
                    bold(false);
                    inverse(false);
                    line("################################");
                    line("################################");
                    left();
                    line("\n\n"); // Extra space
                }

                left();

                // Highlight Delivery
                const isDelivery = (data.tableId && (data.tableId.toString().includes('توصيل') || data.tableId.toString().toLowerCase().includes('delivery'))) || data.type === 'delivery';

                if (isDelivery) {
                    inverse(true); big(true); center();
                    line(`>>> ${data.tableId || 'DELIVERY'} <<<`);
                    left(); big(false); inverse(false);
                } else {
                    line(`Table: ${data.tableId || 'TAKEAWAY'}`);
                }

                line(`No: ${data.ticketNumber || '-'}`);
                line(`Heure: ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`);
                if (data.clientName || data.serveur) {
                    line(`Serveur/Client: ${data.clientName || data.serveur}`);
                }
                line("--------------------------------");

                data.items.forEach(i => {
                    if (isK) big(true);

                    // Resolve the correct display name for mix items
                    const isMixItem = (i.type || '').toLowerCase() === 'mix';
                    const plateTypeDisplay = isMixItem
                        ? (i.plateType === 'sandwich' ? 'SANDWICH MIX' : i.plateType === 'shawarma' ? 'SHAWARMA MIX' : i.plateType === 'plate' ? 'PLAT MIX' : (i.name || 'MIX'))
                        : (i.name || '');

                    const displayName = isMixItem ? plateTypeDisplay : (i.name || '');
                    const breadStr = i.breadType ? ` [${i.breadType}]` : '';

                    // Quantity First Format: 1x Name
                    const qtyStr = `${i.quantity}x `;
                    const nameStr = displayName + breadStr;

                    if (!isK && i.price) {
                        // 1x Name (Price DZ)
                        bold(true); writeText(qtyStr, false); bold(false);
                        writeText(nameStr, false);
                        line(` (${i.price} DZ)`);
                    } else {
                        // 1x Name (Kitchen format)
                        bold(true); writeText(qtyStr, false); bold(false);
                        line(nameStr);
                    }

                    if (isK) big(false);

                    // Print Ingredients (Kitchen only)
                    if (isK && i.ingredients && i.ingredients.length > 0) {
                        const ingredientsStr = i.ingredients.map(ing => translateText(ing)).join(', ');
                        line(`  [${ingredientsStr}]`);
                    }

                    // Print free addons (selectedAddons - already resolved to names by printToKitchen)
                    if (i.selectedAddons?.length) {
                        i.selectedAddons.forEach(addon => {
                            line(`  + ${addon}`);
                        });
                    }

                    // Print paid addons with qty (if not already resolved into selectedAddons)
                    // This handles the case where executeDirectPrint is called directly (not via printToKitchen)
                    if (i.paidAddonsWithQty && Object.keys(i.paidAddonsWithQty).length > 0) {
                        // selectedAddons already has resolved paid addons if via printToKitchen
                        // Only print raw paidAddonsWithQty if selectedAddons doesn't already include them
                        const alreadyResolved = i.selectedAddons && i.selectedAddons.some(a => a.includes('x'));
                        if (!alreadyResolved) {
                            Object.entries(i.paidAddonsWithQty).forEach(([id, qty]) => {
                                line(`  + ID:${id} x${qty}`);
                            });
                        }
                    }

                    // Print custom ingredients from mix builder (makhzon)
                    if (i.customIngredients && i.customIngredients.length > 0) {
                        if (isK) {
                            line(`  ------`);
                        }
                        i.customIngredients.forEach(ci => {
                            const ciLine = `  -> ${ci.name} x${ci.quantity}`;
                            if (isK) {
                                bold(true); line(ciLine); bold(false);
                            } else {
                                line(`${ciLine} (+${ci.price * ci.quantity} DZ)`);
                            }
                        });
                    }

                    // Print Item Notes (BOTH Kitchen and Invoice) - ENHANCED VISIBILITY
                    if (i.notes && i.notes.trim() !== "") {
                        console.log(`[Printer] Item has note: "${i.notes}"`);
                        if (isK) {
                            inverse(true); bold(true);
                            line(`  ** NOTE: ${i.notes}`);
                            bold(false); inverse(false);
                        } else {
                            bold(true);
                            line(`  ** NOTE: ${i.notes}`);
                            bold(false);
                        }
                    }
                });


                if (data.total) {
                    line("--------------------------------");
                    bold(true); big(true); line(`TOTAL: ${data.total} DZ`); big(false); bold(false);
                }

                // Print common Order Notes (KITCHEN ONLY) - ENHANCED VISIBILITY
                if (data.notes && data.notes.trim() !== "" && isK) {
                    console.log(`[Printer] Order has note: "${data.notes}"`);
                    line("================================");
                    inverse(true); bold(true); big(true);
                    line("NOTE COMMANDE");
                    big(false); inverse(false);
                    bold(true);
                    line(data.notes);
                    bold(false);
                    line("================================");
                }

                line("--------------------------------");
                if (!isK) {
                    center();
                    bold(true); line("DAR DARKOM \x03"); bold(false);
                    line("--------------------------------");
                    line("FB: Gombita Food");
                    line("Insta: gombita_food");
                    line("TikTok: gombita.food");
                }

                line("\n\n\n\x1D\x56\x41\x00"); // Cut
                client.end();
                resolve();
            } catch (err) { client.destroy(); reject(err); }
        });

        client.on('error', (err) => { client.destroy(); reject(err); });
        client.on('timeout', () => { client.destroy(); reject(new Error('Printer Timeout')); });
    });
}

// Logic: Decide whether to print locally (TCP) or broadcast (Bridge)
const sendToPrinter = async (printer, data, req) => {
    const isCloud = !!process.env.RENDER || process.env.IS_CLOUD === 'true';
    const cloudSocket = req.app.get('cloudSocket');

    if (isCloud) {
        // Cloud Mode: Broadcast to Desktop Bridge via Socket.IO
        const io = req.app.get('socketio');
        if (io) {
            io.emit('remote-print', { printer, data });
            console.log(`☁️ [Cloud] Broadcasting print job for ${printer.name}`);
            return { success: true, method: 'broadcast' };
        } else {
            console.error('❌ [Cloud] Socket.io not found in request');
            throw new Error('Socket.io not available for cloud printing');
        }
    } else {
        // Local Mode: Try Direct TCP Print first
        try {
            console.log(`🏠 [Local] Attempting direct print to ${printer.name} (${printer.ip})...`);
            const result = await executeDirectPrint(printer, data);

            // If we have a cloudSocket connected, also relay it to the cloud 
            // so a remote bridge can pick it up if needed.
            if (cloudSocket && cloudSocket.connected) {
                console.log(`📤 [Local] Relaying print job to Cloud Bridge as backup...`);
                cloudSocket.emit('remote-print', { printer, data });
            }

            return result;
        } catch (err) {
            console.warn(`🏠 [Local] Direct print failed: ${err.message}. Trying Cloud Bridge relay...`);

            // Fallback: If direct print fails, try to broadcast via Cloud Bridge
            if (cloudSocket && cloudSocket.connected) {
                cloudSocket.emit('remote-print', { printer, data });
                console.log(`📤 [Local] Broadcasted to Cloud Bridge after direct print failure.`);
                return { success: true, method: 'bridge-relay' };
            }

            throw err;
        }
    }
};

// Helper: Routes items to correct kitchen printers
const printToKitchen = async (data) => {
    const { items, ticketNumber, tableId, serveur, notes, title, req } = data;
    const results = [];
    try {
        console.log(`[Kitchen] Processing ticket #${ticketNumber} for table ${tableId}`);
        console.log(`[Kitchen] Order-level notes: "${notes || 'NONE'}"`);
        items.forEach((item, idx) => {
            if (item.notes) {
                console.log(`[Kitchen] Item ${idx} (${item.name}) has note: "${item.notes}"`);
            }
        });

        // Fetch all Addons to resolve IDs to Name (+Price)
        const allAddons = await Addon.find();
        const addonMap = new Map(allAddons.map(a => [a.id, a]));

        // Process items to resolve addons and ensure plain object
        const processedItems = items.map(rawItem => {
            // Handle if it's a Mongoose document
            const i = rawItem.toObject ? rawItem.toObject() : rawItem;

            const resolvedAddons = (i.selectedAddons || []).map(idOrName => {
                const addon = addonMap.get(idOrName) || allAddons.find(a => a._id.toString() === idOrName);
                if (addon) {
                    return `${addon.name} (+${addon.price} DZ)`;
                }
                return idOrName;
            });

            // Handle paidAddonsWithQty if present (newer structure)
            if (i.paidAddonsWithQty) {
                Object.entries(i.paidAddonsWithQty).forEach(([id, qty]) => {
                    const addon = addonMap.get(id);
                    if (addon) {
                        resolvedAddons.push(`${addon.name} x${qty} (+${addon.price * qty} DZ)`);
                    }
                });
            } else if (i.paidAddons) {
                (i.paidAddons || []).forEach(id => {
                    const addon = addonMap.get(id);
                    if (addon) resolvedAddons.push(`${addon.name} (+${addon.price} DZ)`);
                });
            }

            // Preserve all important fields including ingredients and notes
            return {
                ...i,
                selectedAddons: resolvedAddons,
                ingredients: i.ingredients || [],
                notes: i.notes || ''
            };
        });

        // Group identical items for kitchen efficiency
        const groupedItems = [];
        processedItems.forEach(item => {
            // Sort addons to ensure grouping works regardless of selection order
            const addonsCmp = [...(item.selectedAddons || [])].sort();

            const existing = groupedItems.find(g =>
                g.name === item.name &&
                g.breadType === item.breadType &&
                (g.notes || '') === (item.notes || '') &&
                JSON.stringify([...(g.selectedAddons || [])].sort()) === JSON.stringify(addonsCmp)
            );

            if (existing) {
                existing.quantity += item.quantity;
            } else {
                groupedItems.push({ ...item });
            }
        });

        const printers = await Printer.find({ enabled: true });

        if (printers.length === 0) {
            console.log('[Kitchen] No enabled printers found.');
            return results;
        }

        let printedCount = 0;

        for (const p of printers) {
            const types = (p.productTypes || []).map(t => t.toLowerCase().trim()); // e.g. ['sandwich'], ['shawarma'], ['plate']

            // Allow 'all' type or kitchen specific matching
            if (types.includes('total') && types.length === 1 && !types.includes('all')) continue;

            const itemsMatch = groupedItems.filter(i => {
                const mainType = (i.type || '').toLowerCase().trim();

                // Smart Drink Filtering:
                // User Request: "mchrob ghazi mydirch print" (Soda shouldn't print [to kitchen])
                // BUT "ki ndir add ghil machrob mhich dir takid why" (When I add only drink it doesn't confirm [print] why?)
                // Solution: Drinks ONLY go to printers explicitly configured for 'drink', 'boisson', or 'bar'.
                // They are EXCLUDED from 'all' or food-specific printers to prevent kitchen noise.
                if (mainType === 'drink' || mainType === 'boisson') {
                    if (types.includes('drink') || types.includes('boisson') || types.includes('bar')) {
                        return true;
                    }
                    return false; // Skip for 'all', 'sandwich', etc.
                }

                // 2. 'All' printers get everything (now excluding drinks unless explicit above)
                if (types.includes('all')) return true;

                // 3. Exact Category Match (e.g. Printer 'sandwich' gets 'sandwich' items)
                if (types.includes(mainType)) return true;

                // 4. Special Handling for 'Mix' / 'Plate'
                if ((mainType === 'plate' || mainType === 'mix')) {
                    // Dynamically route 'mix' based on content
                    if (mainType === 'mix') {
                        const bread = (i.breadType || '').toUpperCase();
                        const lowerName = (i.name || '').toLowerCase();
                        const addonsStr = (i.selectedAddons || []).join(' ').toLowerCase();
                        const customIngStr = (i.customIngredients || []).map(ci => ci.name).join(' ').toLowerCase();

                        const combinedContent = `${lowerName} ${addonsStr} ${customIngStr}`;

                        const isShawarmaContent = bread.includes('SHAWARMA') || combinedContent.includes('shawarma');
                        const isSandwichContent = bread.includes('MATLO3') || bread.includes('BAGUETTE') || combinedContent.includes('sandwich') || combinedContent.includes('sandawitch');

                        // If printer is for shawarma and item has shawarma content
                        if (types.includes('shawarma') && isShawarmaContent) return true;

                        // If printer is for sandwich and item has sandwich content
                        if (types.includes('sandwich') && isSandwichContent) return true;

                        // Default fallback: if no specific content match, but it's a sandwich bread
                        if (isSandwichContent && types.includes('sandwich')) return true;
                    }

                    // If printer handles 'plate', it gets plates/mixes
                    if (types.includes('plate') || types.includes('plat')) return true;

                    // If the mix has a specific plateType (like 'shawarma' inside a mix), route it there too
                    if (types.includes('mix')) return true;

                    if (i.plateType && types.includes(i.plateType.toLowerCase().trim())) return true;
                }

                return false;
            });

            if (itemsMatch.length > 0) {
                try {
                    console.log(`[Kitchen] Sending ${itemsMatch.length} items to printer ${p.name} (${p.ip})`);
                    // If no global title is provided, use printer name as title
                    const finalTitle = title || p.name;
                    await sendToPrinter(p, { items: itemsMatch, title: finalTitle, ticketNumber, tableId, serveur, notes }, req);
                    results.push({ printer: p.name, status: 'success' });
                    printedCount++;
                } catch (e) {
                    console.error(`[Kitchen] Failed to print to ${p.name}:`, e.message);
                    results.push({ printer: p.name, status: 'error', error: e.message });
                }
            }
        }

        if (printedCount === 0) {
            console.log('[Kitchen] No matching printers found for items in this order.');
        }

    } catch (e) { console.error('Kitchen Routing Error:', e); }
    return results;
};


// Route: Get Printer Status (List all)
router.get('/status', async (req, res) => {
    try {
        const printers = await Printer.find();
        res.json({ success: true, printers });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Route: Add Printer
router.post('/add', async (req, res) => {
    try {
        const { id, name, ip, port, productTypes } = req.body;
        // Check if ID exists
        const exists = await Printer.findOne({ id });
        if (exists) return res.status(400).json({ success: false, error: 'Printer ID already exists' });

        const newPrinter = new Printer({
            id,
            name,
            ip,
            port: port || 9100,
            enabled: true,
            productTypes: productTypes || []
        });
        await newPrinter.save();
        res.json({ success: true, message: 'Printer added successfully', printer: newPrinter });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Route: Update Printer Config
router.put('/config', async (req, res) => {
    try {
        const { stationId, name, ip, port, enabled, productTypes } = req.body;
        const printer = await Printer.findOne({ id: stationId });
        if (!printer) return res.status(404).json({ success: false, error: 'Printer not found' });

        if (name) printer.name = name;
        if (ip) printer.ip = ip;
        if (port) printer.port = port;
        if (enabled !== undefined) printer.enabled = enabled;
        if (productTypes) printer.productTypes = Array.isArray(productTypes) ? productTypes.map(t => t.toLowerCase()) : productTypes.toLowerCase();

        await printer.save();
        res.json({ success: true, message: 'Printer updated successfully', printer });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Route: Delete Printer
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const result = await Printer.deleteOne({ id });
        if (result.deletedCount === 0) return res.status(404).json({ success: false, error: 'Printer not found' });
        res.json({ success: true, message: 'Printer deleted successfully' });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Route: Test Printer
router.post('/test/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const printer = await Printer.findOne({ id });
        if (!printer) return res.status(404).json({ success: false, error: 'Printer not found' });

        await sendToPrinter(printer, {
            title: "TEST PAGE",
            items: [],
            ticketNumber: "TEST",
            tableId: "SYSTEM",
            serveur: "Admin"
        }, req);

        res.json({ success: true, message: 'Test page sent successfully' });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Route: Discover Printers (Placeholder)
router.post('/discover', async (req, res) => {
    // In a real scenario, this would scan the local network.
    // For now, we just return success as "discovery" isn't implemented server-side yet.
    res.json({ success: true, message: 'Discovery started (check logs if implemented)' });
});

// Route: Print raw data to kitchen
router.post('/print-raw', async (req, res) => {
    try {
        const { items, ticketNumber, tableId, serveurName, type, notes } = req.body;
        console.log(`[Printer] Direct raw print requested for #${ticketNumber}`);

        const results = await printToKitchen({
            items,
            ticketNumber,
            tableId,
            serveur: serveurName,
            type,
            notes,
            req
        });

        res.json({ success: true, results });
    } catch (err) {
        console.error('[Printer] Raw print failed:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// Route: Re-print specific order
router.post('/print-order', async (req, res) => {
    try {
        const { orderId } = req.body;
        const Order = require('../models/Order');
        const o = await Order.findById(orderId);
        if (!o) return res.status(404).json({ success: false });

        const results = await printToKitchen({
            items: o.items,
            ticketNumber: o.ticketNumber,
            tableId: o.tableId === 0 ? (o.type === 'delivery' ? 'DELIVERY' : 'TAKEAWAY') : o.tableId,
            serveur: o.serveurName,
            req
        });
        res.json({ success: true, results });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Route: Print Invoice
router.post('/print-invoice', async (req, res) => {
    try {
        const { tableId, items, total, caissier, ticketNumbers, type, clientName, clientPhone, clientAddress } = req.body;
        const printers = await Printer.find({ enabled: true, productTypes: { $in: [/total/i, /all/i] } });

        const results = [];
        // Format ticket numbers for the total invoice (Reset at 50)
        const formattedTicketNumbers = (ticketNumbers || []).map(n => {
            const num = parseInt(n);
            if (isNaN(num)) return n;
            return (num % 50) || 50;
        });

        for (const p of printers) {
            try {
                await sendToPrinter(p, {
                    items,
                    title: 'INVOICE 🧾',
                    ticketNumber: formattedTicketNumbers.join(', '),
                    tableId,
                    serveur: caissier,
                    isInvoice: true,
                    total,
                    type,
                    clientName,
                    clientPhone,
                    clientAddress
                }, req);
                results.push({ printer: p.name, status: 'success' });
            } catch (e) {
                results.push({ printer: p.name, status: 'error', error: e.message });
            }
        }
        res.json({ success: true, results });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Route: Open Cash Drawer
router.post('/open-drawer', async (req, res) => {
    try {
        const printer = await Printer.findOne({ productTypes: { $in: [/total/i, /all/i] }, enabled: true });
        if (!printer) return res.status(404).json({ success: false, error: 'Total printer not found' });

        await sendToPrinter(printer, { openDrawer: true, onlyDrawer: true }, req);
        res.json({ success: true, message: 'Drawer command sent' });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

module.exports = router;
module.exports.printToKitchen = printToKitchen;
module.exports.sendToPrinter = sendToPrinter;
module.exports.executeDirectPrint = executeDirectPrint;
