const express = require('express');
const router = express.Router();
const net = require('net');

// In-memory printer storage (could be moved to MongoDB later)
let printers = [
    { id: 'sandwich', name: 'طابعة السندويتش', ip: '192.168.1.100', port: 9100, enabled: true, productTypes: ['sandwich'] },
    { id: 'shawarma', name: 'طابعة الشاورما', ip: '192.168.1.101', port: 9100, enabled: true, productTypes: ['shawarma'] },
    { id: 'drinks', name: 'طابعة المشروبات', ip: '192.168.1.102', port: 9100, enabled: true, productTypes: ['drink'] }
];

// Get printer status
router.get('/status', (req, res) => {
    res.json({ success: true, printers });
});

// Update printer config
router.put('/config', (req, res) => {
    const { stationId, ip, enabled } = req.body;
    const printer = printers.find(p => p.id === stationId);
    if (printer) {
        printer.ip = ip;
        printer.enabled = enabled;
        res.json({ success: true, message: 'Updated successfully' });
    } else {
        res.status(404).json({ success: false, error: 'Printer not found' });
    }
});

// Add printer
router.post('/add', (req, res) => {
    const { stationId, name, ip, port, productTypes } = req.body;
    if (printers.find(p => p.id === stationId)) {
        return res.status(400).json({ success: false, error: 'ID already exists' });
    }
    printers.push({ id: stationId, name, ip, port: port || 9100, enabled: true, productTypes });
    res.json({ success: true, message: 'Printer added' });
});

// Test printer (Send a test page)
router.post('/test/:id', (req, res) => {
    const printer = printers.find(p => p.id === req.params.id);
    if (!printer) return res.status(404).json({ success: false, error: 'Not found' });

    const client = new net.Socket();
    client.setTimeout(3000);

    client.connect(printer.port, printer.ip, () => {
        // Simple ESC/POS test
        client.write('\x1B\x40'); // Initialize
        client.write('\x1B\x61\x01'); // Center
        client.write('TEST PRINT\n');
        client.write(printer.name + '\n');
        client.write('----------------\n');
        client.write('\x1B\x64\x03'); // Feed 3 lines
        client.write('\x1D\x56\x41\x00'); // Cut
        client.end();
        res.json({ success: true });
    });

    client.on('error', (err) => {
        res.status(500).json({ success: false, error: err.message });
    });

    client.on('timeout', () => {
        client.destroy();
        res.status(500).json({ success: false, error: 'Timeout' });
    });
});

// Internal helper for other routes
const printToKitchen = async (data) => {
    const { items, title, ticketNumber, tableId, serveur } = data;
    const results = [];

    // Group items by their type
    const groupedItems = {};
    items.forEach(item => {
        // Fallback to 'sandwich' if no type or if type doesn't have a printer
        let type = item.type || 'sandwich';
        if (!groupedItems[type]) groupedItems[type] = [];
        groupedItems[type].push(item);
    });

    for (const type in groupedItems) {
        const targetPrinters = printers.filter(p => p.enabled && p.productTypes.includes(type));

        for (const printer of targetPrinters) {
            try {
                await sendToPrinter(printer, {
                    items: groupedItems[type],
                    title: printer.name, // Use printer name as title for kitchen print
                    ticketNumber,
                    tableId,
                    serveur
                });
                results.push({ printer: printer.name, status: 'success' });
            } catch (err) {
                results.push({ printer: printer.name, status: 'error', error: err.message });
            }
        }
    }
    return results;
};

// API Endpoint
router.post('/print-order', async (req, res) => {
    try {
        const results = await printToKitchen(req.body);
        res.json({ success: true, results });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

function sendToPrinter(printer, data) {
    return new Promise((resolve, reject) => {
        const client = new net.Socket();
        client.setTimeout(5000);

        client.connect(printer.port, printer.ip, () => {
            // ESC/POS Formating
            client.write('\x1B\x40'); // Init
            client.write('\x1B\x74\x11'); // Arabic Windows-1256 (if supported by printer)
            // Note: ARABIC printing in ESC/POS usually requires specialized libraries or image rendering.
            // For now, we'll send it simply.

            client.write('\x1B\x61\x01'); // Center
            client.write('\x1B\x21\x30'); // Double height/width
            client.write(`TICKET #${data.ticketNumber}\n`);
            client.write('\x1B\x21\x00'); // Standard
            client.write(`${data.title}\n`);
            client.write('--------------------------------\n');
            client.write('\x1B\x61\x00'); // Left
            client.write(`Table: ${data.tableId} | Serveur: ${data.serveur}\n`);
            client.write('--------------------------------\n');

            data.items.forEach(item => {
                client.write(`${item.quantity} x ${item.name}\n`);
                if (item.breadType) client.write(`  - ${item.breadType}\n`);
                if (item.selectedAddons && item.selectedAddons.length > 0) {
                    client.write(`  + ${item.selectedAddons.join(', ')}\n`);
                }
            });

            client.write('--------------------------------\n');
            client.write('\x1B\x64\x05'); // Feed
            client.write('\x1D\x56\x41\x00'); // Cut
            client.end();
            resolve();
        });

        client.on('error', reject);
        client.on('timeout', () => {
            client.destroy();
            reject(new Error('Printer Timeout'));
        });
    });
}

module.exports = router;
module.exports.printToKitchen = printToKitchen;
