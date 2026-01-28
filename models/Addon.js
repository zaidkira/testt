const mongoose = require('mongoose');

const AddonSchema = new mongoose.Schema({
    name: { type: String, required: true },
    type: { type: String, enum: ['free', 'paid'], required: true },
    price: { type: Number, default: 0 },
    category: { type: String, enum: ['sauce', 'vegetable', 'cheese', 'other'], default: 'other' }
});

module.exports = mongoose.model('Addon', AddonSchema);
