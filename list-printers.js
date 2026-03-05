require('dotenv').config();
const mongoose = require('mongoose');
const Printer = require('./models/Printer');

async function checkPrinters() {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        const printers = await Printer.find();
        console.log('--- Configured Printers ---');
        printers.forEach(p => {
            console.log(`ID: ${p.id}, Name: ${p.name}, IP: ${p.ip}, Port: ${p.port}, Enabled: ${p.enabled}, Types: ${p.productTypes}`);
        });
        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}
checkPrinters();
