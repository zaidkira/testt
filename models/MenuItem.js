const mongoose = require('mongoose');

const MenuItemSchema = new mongoose.Schema({
    name: { type: String, required: true },
    type: {
        type: String,
        enum: ['sandwich', 'shawarma', 'drink', 'tacos', 'burger', 'pizza', 'plate', 'side', 'dessert', 'other'],
        required: true
    },
    price: { type: Number, required: true },
    ingredients: [String],
});

module.exports = mongoose.model('MenuItem', MenuItemSchema);
