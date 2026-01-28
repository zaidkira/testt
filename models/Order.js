const mongoose = require('mongoose');

const OrderItemSchema = new mongoose.Schema({
    menuItemId: String,
    name: String,
    type: String,
    quantity: Number,
    price: Number,
    hasExtras: Boolean,
    extras: String,
    selectedAddons: [String],
    paidAddons: [String],
    breadType: String,
});

const OrderSchema = new mongoose.Schema({
    tableId: Number,
    serveurId: String,
    serveurName: String,
    caissierName: String,
    items: [OrderItemSchema],
    timestamp: { type: Date, default: Date.now },
    ticketNumber: Number,
    status: { type: String, enum: ['pending', 'paid', 'cancelled'], default: 'pending' },
    total: Number,
    type: { type: String, enum: ['dine-in', 'delivery', 'takeaway'], default: 'dine-in' },
    paymentMethod: { type: String, enum: ['cash', 'card', 'transfer', 'other'], default: 'cash' },
    notes: String,
    clientInfo: {
        name: String,
        phone: String,
        address: String,
    },
    paidAt: Date, // Track exact payment time
}, { timestamps: true }); // Enable automatic createdAt/updatedAt

OrderSchema.index({ status: 1, timestamp: -1 });
OrderSchema.index({ tableId: 1, status: 1 });
OrderSchema.index({ type: 1 });

module.exports = mongoose.model('Order', OrderSchema);
