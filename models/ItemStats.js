const mongoose = require('mongoose');

const ItemStatsSchema = new mongoose.Schema({
    menuItemId: { type: String, required: true, unique: true },
    name: String,
    totalQuantity: { type: Number, default: 0 },
    totalRevenue: { type: Number, default: 0 }
});

module.exports = mongoose.model('ItemStats', ItemStatsSchema);
