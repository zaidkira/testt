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
    plateType: String,
    ingredients: [String],
    paidAddonsWithQty: { type: Map, of: Number }, // Support new qty system
    notes: String, // ملاحظات خاصة لكل صنف
    customIngredients: [{
        name: String,
        price: Number,
        quantity: Number
    }]
});

const OrderSchema = new mongoose.Schema({
    tableId: Number,
    serveurId: String,
    serveurName: String,
    caissierName: String,
    items: [OrderItemSchema],
    timestamp: { type: Date, default: Date.now },
    ticketNumber: Number,
    status: { type: String, enum: ['draft', 'pending', 'paid', 'cancelled'], default: 'pending' },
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
    modifications: [{
        type: { type: String, enum: ['add', 'remove', 'edit', 'cancel'] },
        itemName: String,
        details: String,
        timestamp: { type: Date, default: Date.now },
        user: String
    }],
    archived: { type: Boolean, default: false }
}, { timestamps: true }); // Enable automatic createdAt/updatedAt

OrderSchema.index({ status: 1, timestamp: -1 });
OrderSchema.index({ tableId: 1, status: 1 });
OrderSchema.index({ type: 1 });

module.exports = mongoose.model('Order', OrderSchema);
