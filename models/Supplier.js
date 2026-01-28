const mongoose = require('mongoose');

const SupplierSchema = new mongoose.Schema({
    name: { type: String, required: true },
    type: String,
    lastDelivery: { type: Date, default: Date.now },
    isPaid: { type: Boolean, default: false },
    amount: { type: Number, default: 0 },
});

module.exports = mongoose.model('Supplier', SupplierSchema);
