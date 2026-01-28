const mongoose = require('mongoose');

const SystemStatsSchema = new mongoose.Schema({
    id: { type: String, default: 'main_stats' },
    totalRevenue: { type: Number, default: 0 },
    todayRevenue: { type: Number, default: 0 },
    totalOrdersCount: { type: Number, default: 0 },
    lastResetDate: { type: Date, default: Date.now }
});

module.exports = mongoose.model('SystemStats', SystemStatsSchema);
