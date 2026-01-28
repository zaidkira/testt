const mongoose = require('mongoose');

const ExpenseSchema = new mongoose.Schema({
    type: { type: String, enum: ['salary', 'supplier', 'other'], required: true },
    amount: { type: Number, required: true },
    description: String,
    timestamp: { type: Date, default: Date.now },
    recipientName: String,
});

module.exports = mongoose.model('Expense', ExpenseSchema);
