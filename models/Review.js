const mongoose = require('mongoose');

const ReviewSchema = new mongoose.Schema({
    name: { type: String, required: true },
    text: { type: String, required: true },
    rating: { type: Number, default: 5 },
    timestamp: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Review', ReviewSchema);
