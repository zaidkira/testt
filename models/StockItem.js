const mongoose = require('mongoose');

const StockItemSchema = new mongoose.Schema({
    name: { type: String, required: true },
    quantity: { type: Number, default: 0 },
    unit: { type: String, required: true },
    minQuantity: { type: Number, default: 0 },
});

module.exports = mongoose.model('StockItem', StockItemSchema);
