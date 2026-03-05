const mongoose = require('mongoose');

const PrinterSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    ip: { type: String, required: true },
    port: { type: Number, default: 9100 },
    enabled: { type: Boolean, default: true },
    productTypes: [{ type: String }] // ['sandwich', 'shawarma', 'drink', 'total']
});

module.exports = mongoose.model('Printer', PrinterSchema);
