const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const User = require('../models/User');

// Get dashboard statistics (Space-Efficient Version)
router.get('/stats', async (req, res) => {
    try {
        const SystemStats = require('../models/SystemStats');
        const ItemStats = require('../models/ItemStats');

        // Fetch aggregated stats
        let stats = await SystemStats.findOne({ id: 'main_stats' });
        if (!stats) {
            stats = { totalRevenue: 0, todayRevenue: 0, totalOrdersCount: 0 };
        }

        // Fetch top selling items from aggregated counts
        const topSellingItemsData = await ItemStats.find()
            .sort({ totalQuantity: -1 })
            .limit(5);

        const topSellingItems = topSellingItemsData.map(item => ({
            name: item.name || 'غير معروف',
            count: item.totalQuantity
        }));

        // Calculate revenue by category using aggregation
        const categoryStats = await Order.aggregate([
            { $unwind: "$items" },
            { $match: { status: "paid" } },
            {
                $group: {
                    _id: "$items.type",
                    revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } }
                }
            }
        ]);

        const revenueByCategory = categoryStats.map(cat => ({
            name: cat._id || 'أخرى',
            value: cat.revenue
        }));

        // If no categories yet, add total
        if (revenueByCategory.length === 0) {
            revenueByCategory.push({ name: 'إجمالي', value: stats.totalRevenue });
        }

        // Fetch recent payments (last 50 paid orders)
        const recentPaidOrders = await Order.find({ status: 'paid' })
            .sort({ timestamp: -1 })
            .limit(50);

        const recentPayments = recentPaidOrders.map(order => ({
            id: order._id,
            orderId: order._id,
            tableId: order.tableId,
            amount: order.total,
            timestamp: order.timestamp,
            caissierName: order.caissierName || order.serveurName || 'غير محدد',
        }));

        res.json({
            totalRevenue: stats.totalRevenue,
            todayRevenue: stats.todayRevenue,
            totalOrders: stats.totalOrdersCount,
            paidOrders: stats.totalOrdersCount,
            topSellingItems,
            revenueByCategory,
            recentPayments
        });
    } catch (err) {
        console.error('Error fetching optimized stats:', err);
        res.status(500).json({ message: err.message });
    }
});

// Get all payments
router.get('/payments', async (req, res) => {
    try {
        const paidOrders = await Order.find({ status: 'paid' }).sort({ timestamp: -1 });

        const payments = paidOrders.map(order => ({
            id: order._id,
            orderId: order._id,
            tableId: order.tableId,
            amount: order.total,
            timestamp: order.timestamp,
            caissierName: order.serveurName || 'غير محدد',
        }));

        res.json(payments);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;
