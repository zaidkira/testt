const mongoose = require('mongoose');

const MenuItemSchema = new mongoose.Schema({
    name: { type: String, required: true },
    type: {
        type: String,
        enum: ['sandwich', 'shawarma', 'drink', 'tacos', 'burger', 'pizza', 'plate', 'plat', 'side', 'dessert', 'mix', 'other'],
        required: true
    },
    plateType: {
        type: String,
        enum: ['sandwich', 'shawarma', 'none'],
        default: 'none'
    },
    price: { type: Number, required: true },
    ingredients: [String],
    recipe: [{
        stockItem: { type: mongoose.Schema.Types.ObjectId, ref: 'StockItem' },
        amount: { type: Number, default: 0 } // Amount in grams/units
    }]
});

module.exports = mongoose.model('MenuItem', MenuItemSchema);
