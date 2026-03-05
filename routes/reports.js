const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const User = require('../models/User');
const Employee = require('../models/Employee');
const auth = require('../middleware/auth');

// Get dashboard statistics (Space-Efficient Version)
router.get('/stats', auth(['admin', 'caissier']), async (req, res) => {
    try {
        const SystemStats = require('../models/SystemStats');
        const ItemStats = require('../models/ItemStats');

        // Calculate REAL-TIME stats from today's orders (since 3:00 AM reset)
        const today = new Date();
        const resetTime = new Date();
        resetTime.setHours(3, 0, 0, 0);
        if (today < resetTime) {
            resetTime.setDate(resetTime.getDate() - 1);
        }

        const todayStats = await Order.aggregate([
            { $match: { status: 'paid', timestamp: { $gte: resetTime }, archived: { $ne: true } } },
            {
                $group: {
                    _id: null,
                    revenue: { $sum: '$total' },
                    count: { $sum: 1 }
                }
            }
        ]);

        const realTodayRevenue = todayStats.length > 0 ? todayStats[0].revenue : 0;
        const realTodayCount = todayStats.length > 0 ? todayStats[0].count : 0;

        // Fetch aggregated stats (for total historical revenue)
        let stats = await SystemStats.findOne({ id: 'main_stats' });
        if (!stats) {
            stats = { totalRevenue: 0, todayRevenue: realTodayRevenue, totalOrdersCount: realTodayCount };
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

// Get all payments (Admin/Cashier)
router.get('/payments', auth(['admin', 'caissier']), async (req, res) => {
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

// 📊 تقرير الموظفين الشامل للمدير
router.get('/employees', auth('admin'), async (req, res) => {
    try {
        const employees = await Employee.find();

        // حساب بداية ونهاية الأسبوع الحالي
        const now = new Date();
        const dayOfWeek = now.getDay();
        const weekStart = new Date(now);
        weekStart.setDate(now.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1));
        weekStart.setHours(0, 0, 0, 0);

        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekStart.getDate() + 6);
        weekEnd.setHours(23, 59, 59, 999);

        // إنشاء تقرير مفصل لكل موظف
        const employeeReports = employees.map(emp => {
            const weeklySalary = emp.calculateWeeklySalary(weekStart, weekEnd);

            // حساب أيام الغياب هذا الأسبوع
            const absences = emp.attendance.filter(a =>
                !a.present &&
                new Date(a.date) >= weekStart &&
                new Date(a.date) <= weekEnd
            );

            // حساب إجمالي السلف (كل الوقت)
            const totalAdvancesAllTime = emp.advances.reduce((sum, adv) => sum + Math.abs(adv.amount), 0);

            // حساب الأيام غير المدفوعة (كل الوقت)
            const unpaidDays = emp.attendance.filter(a => a.present && !a.paid).length;
            const unpaidSalary = unpaidDays * emp.dailyWage;

            return {
                id: emp._id,
                name: emp.name,
                dailyWage: emp.dailyWage,
                initialBalance: emp.initialBalance || 0,

                // إحصائيات الأسبوع الحالي
                weeklyStats: {
                    daysWorked: weeklySalary.daysWorked,
                    absences: absences.length,
                    grossSalary: weeklySalary.grossSalary,
                    advances: weeklySalary.totalAdvances,
                    netSalary: weeklySalary.netSalary,
                    weekStart: weekStart,
                    weekEnd: weekEnd
                },

                // إحصائيات عامة
                overallStats: {
                    totalUnpaidDays: unpaidDays,
                    totalUnpaidSalary: unpaidSalary,
                    totalAdvances: totalAdvancesAllTime,
                    totalAttendanceRecords: emp.attendance.length
                },

                // آخر 5 سجلات حضور
                recentAttendance: emp.attendance
                    .sort((a, b) => new Date(b.date) - new Date(a.date))
                    .slice(0, 5)
                    .map(a => ({
                        date: a.date,
                        present: a.present,
                        paid: a.paid,
                        note: a.note
                    })),

                // آخر 5 سلف
                recentAdvances: emp.advances
                    .sort((a, b) => new Date(b.date) - new Date(a.date))
                    .slice(0, 5)
                    .map(adv => ({
                        date: adv.date,
                        amount: Math.abs(adv.amount),
                        note: adv.note
                    }))
            };
        });

        // حساب الإحصائيات الإجمالية
        const totalStats = {
            totalEmployees: employees.length,
            totalWeeklySalaries: employeeReports.reduce((sum, emp) => sum + emp.weeklyStats.grossSalary, 0),
            totalWeeklyAdvances: employeeReports.reduce((sum, emp) => sum + emp.weeklyStats.advances, 0),
            totalWeeklyNet: employeeReports.reduce((sum, emp) => sum + emp.weeklyStats.netSalary, 0),
            totalUnpaidSalaries: employeeReports.reduce((sum, emp) => sum + emp.overallStats.totalUnpaidSalary, 0)
        };

        res.json({
            weekStart,
            weekEnd,
            totalStats,
            employees: employeeReports
        });
    } catch (err) {
        console.error('Error fetching employee report:', err);
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;
