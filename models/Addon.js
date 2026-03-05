const mongoose = require('mongoose');

const AddonSchema = new mongoose.Schema({
    name: { type: String, required: true },
    type: { type: String, enum: ['free', 'paid'], required: true },
    price: { type: Number, default: 0 },
    category: { type: String, enum: ['sauce', 'vegetable', 'cheese', 'mix', 'dessert_sauce', 'other'], default: 'other' },
    recipe: [{
        stockItem: { type: mongoose.Schema.Types.ObjectId, ref: 'StockItem' },
        amount: { type: Number, default: 0 }
    }]
});

module.exports = mongoose.model('Addon', AddonSchema);
