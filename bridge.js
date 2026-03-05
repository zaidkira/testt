/**
 * 🌉 GOMBITA FOOD - PRINTER BRIDGE
 * This script connects your local WiFi printers to the Cloud (Render).
 * Run this on your shop computer.
 */
require('dotenv').config();
const { io } = require('socket.io-client');
const net = require('net');
const iconv = require('iconv-lite');
const { translateText } = require('./utils/translator');

// 1. Configuration - Replace with your Render URL
const CLOUD_URL = "https://gambitafood.onrender.com";

console.log("-----------------------------------------");
console.log("   GOMBITA FOOD - PRINTER BRIDGE 🌉      ");
console.log("-----------------------------------------");
console.log(`📡 Connecting to: ${CLOUD_URL}`);

const socket = io(CLOUD_URL, {
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    transports: ['websocket'], // More stable on Render
});

socket.on('connect', () => {
    console.log("✅ Connected to Cloud Server!");
    console.log("⏳ Waiting for print jobs...");
});

socket.on('disconnect', () => {
    console.log("❌ Disconnected from Cloud Server. Retrying...");
});

socket.on('connect_error', (err) => {
    console.log(`⚠️ Connection Error: ${err.message}`);
});

// 2. Listen for Print Requests
socket.on('remote-print', async (payload) => {
    const { printer, data } = payload;
    console.log(`\n[${new Date().toLocaleTimeString()}] 🖨️ New Print Job: ${data.title || 'Order'}`);
    console.log(`📍 Target: ${printer.name} (${printer.ip}:${printer.port})`);

    if (data.items) {
        console.log(`📋 Items: ${data.items.map(i => `${i.quantity}x ${i.name}`).join(', ')}`);
    }

    try {
        await sendToLocalPrinter(printer, data);
        console.log("✅ Print Successful!");
    } catch (err) {
        console.error(`❌ Print Failed: ${err.message}`);
    }
});

// 3. TCP Printing Logic (ESC/POS)
function sendToLocalPrinter(printer, data) {
    return new Promise((resolve, reject) => {
        const client = new net.Socket();
        client.setTimeout(5000);

        client.connect(printer.port, printer.ip, () => {
            try {
                console.log(`🔌 Connected to printer ${printer.ip}`);

                // ESC/POS Initialization
                client.write('\x1B\x40'); // Initialize

                // Select Code Page 2 (PC850 - Western/French)
                client.write('\x1B\x74\x02');

                // Simple Line Printer (French Only)
                const line = (text = "") => {
                    // Translate Arabic -> French first
                    const frenchText = translateText(text);
                    // Encode to CP850
                    const buf = iconv.encode(frenchText + "\n", 'cp850');
                    client.write(buf);
                };
                const center = () => client.write('\x1B\x61\x01');
                const left = () => client.write('\x1B\x61\x00');
                const right = () => client.write('\x1B\x61\x02');
                const bold = (on) => client.write(on ? '\x1B\x45\x01' : '\x1B\x45\x00');
                const big = (on) => client.write(on ? '\x1D\x21\x11' : '\x1D\x21\x00');

                // Special handling for templates
                const isKitchen = !data.isInvoice;

                // --- TICKET HEADER ---
                // Only show Main Header for Invoice/Central tickets
                if (!isKitchen) {
                    center();
                    big(true);
                    line("GOMBITA FOOD");
                    big(false);
                    line("--------------------------------");
                    bold(true);
                    line(data.title || "TICKET");
                    bold(false);
                } else {
                    // Minimal header for Kitchen
                    center();
                    bold(true);
                    line(data.title || "CUISINE");
                    bold(false);
                }

                if (isKitchen) {
                    // Kitchen Ticket Template - COMPACT VERSION
                    const isDelivery = data.type === 'delivery' || (data.tableId || '').toString().toLowerCase().includes('delivery') || (data.tableId || '').toString().includes('توصيل');
                    const serverLabel = isDelivery ? 'Client' : 'Serveur';
                    const serverName = (isDelivery && data.clientName) ? data.clientName : (data.serveur || '-');

                    line(`Table: ${data.tableId || 'Emporter'} | Ticket: N°${data.ticketNumber || '-'}`);
                    line(`${serverLabel}: ${serverName}`);
                    line("--------------------------------");

                    // Items
                    data.items.forEach(item => {
                        bold(true); // Bold instead of Big to save space
                        line(`${item.name} x${item.quantity}`);
                        bold(false);

                        if (item.breadType) line(`  - ${item.breadType}`);

                        const addons = (item.selectedAddons || []).join(', ');
                        if (addons) {
                            line(`  + ${addons}`);
                        }
                    });
                } else {
                    // Central / Invoice Template - FULL DETAIL
                    const isDelivery = data.type === 'delivery' || (data.tableId || '').toString().toLowerCase().includes('delivery') || (data.tableId || '').toString().includes('توصيل');
                    const serverLabel = isDelivery ? 'Client' : 'Serveur';
                    const serverName = (isDelivery && data.clientName) ? data.clientName : (data.serveur || '-');

                    line(`Table: ${data.tableId || 'Emporter'}`);
                    line(`Ticket: N°${data.ticketNumber || '-'}`);
                    line(`Date: ${new Date().toLocaleString('fr-FR')}`);
                    line(`${serverLabel}: ${serverName}`);
                    line("--------------------------------");

                    // Items list including drinks
                    data.items.forEach(item => {
                        const qty = item.quantity || 1;
                        line(`${item.name} x${qty}`);
                        if (item.breadType) line(`  - ${item.breadType}`);
                        if (item.selectedAddons && item.selectedAddons.length > 0) {
                            line(`  + ${item.selectedAddons.join(', ')}`);
                        }
                    });

                    if (data.total) {
                        line("--------------------------------");
                        bold(true);
                        big(true);
                        line(`TOTAL: ${data.total} DZ`);
                        big(false);
                        bold(false);
                    }
                }

                // --- FOOTER ---
                line("--------------------------------");

                // Only show Footer messages on Invoice
                if (!isKitchen) {
                    center();
                    bold(true);
                    line("Merci de votre visite"); // French
                    bold(false);
                    line("");
                    line("Facebook: Gombita Food");
                    line("Instagram: Gombita_Food");
                    line("TikTok: GombitaFood");
                    line("--------------------------------");
                }

                line("\n\n\n");

                client.write('\x1D\x56\x42\x00'); // Cut (GS V B 0)
                client.end();
                resolve();
            } catch (err) {
                console.error("Printing error:", err);
                client.destroy();
                reject(err);
            }
        });

        client.on('error', (err) => {
            client.destroy();
            reject(err);
        });

        client.on('timeout', () => {
            client.destroy();
            reject(new Error("Printer connection timeout"));
        });
    });
}

