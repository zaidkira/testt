require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Make io accessible to routes
app.set('socketio', io);


app.use(cors());
app.use(express.json());

// MongoDB Connection
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/gambitafood';
mongoose.connect(MONGODB_URI)
    .then(async () => {
        console.log('Connected to MongoDB');
        // --- DATABASE INITIALIZATION (SEEDING) ---
        try {
            const User = require('./models/User');
            const Table = require('./models/Table');
            const MenuItem = require('./models/MenuItem');
            const Addon = require('./models/Addon');
            const SystemStats = require('./models/SystemStats');

            // 1. Seed Users if empty
            const userCount = await User.countDocuments();
            if (userCount === 0) {
                console.log('[Seed] Seeding default users...');
                await User.insertMany([
                    { username: 'admin', password: 'admin', role: 'admin', name: 'المدير' },
                    { username: 'caissier', password: '1234', role: 'caissier', name: 'الكاشير' },
                    { username: 'serveur1', password: '1234', role: 'serveur', name: 'أحمد' },
                    { username: 'serveur2', password: '1234', role: 'serveur', name: 'محمد' }
                ]);
            }

            // 2. Seed Tables if empty
            const tableCount = await Table.countDocuments();
            if (tableCount === 0) {
                console.log('[Seed] Seeding default tables...');
                const initialTables = Array.from({ length: 15 }, (_, i) => ({ number: i + 1, status: 'available' }));
                await Table.insertMany(initialTables);
            }

            // 3. Seed System Stats if missing
            const stats = await SystemStats.findOne({ id: 'main_stats' });
            if (!stats) {
                console.log('[Seed] Initializing system stats...');
                await SystemStats.create({ id: 'main_stats', totalRevenue: 0, todayRevenue: 0, totalOrdersCount: 0 });
            }

            // 4. Seed Menu Items if empty
            const menuCount = await MenuItem.countDocuments();
            if (menuCount === 0) {
                console.log('[Seed] Seeding default menu items...');
                await MenuItem.insertMany([
                    { name: 'سندويتش دجاج', type: 'sandwich', price: 25, ingredients: ['خبز', 'دجاج', 'خضار'] },
                    { name: 'سندويتش لحم', type: 'sandwich', price: 30, ingredients: ['خبز', 'لحم', 'خضار'] },
                    { name: 'شاورما دجاج', type: 'shawarma', price: 35, ingredients: ['خبز', 'دجاج', 'صلصة'] },
                    { name: 'عصير برتقال', type: 'drink', price: 10 },
                    { name: 'ماء معدني', type: 'drink', price: 5 }
                ]);
            }

            console.log('[Seed] Database check completed.');
        } catch (seedErr) {
            console.error('[Seed Error]:', seedErr);
        }
    })
    .catch(err => console.error('MongoDB connection error:', err));

// Socket.io Logic
io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    // Join a room (staff or individual customer)
    socket.on('join-room', (roomName) => {
        socket.join(roomName);
        console.log(`User ${socket.id} joined room: ${roomName}`);
    });

    socket.on('new-order', (order) => {
        // Send to staff (Cashier/Admin)
        io.to('staff').emit('order-received', order);
    });

    socket.on('disconnect', () => {
        console.log('User disconnected');
    });
});

// Import Routes
const orderRoutes = require('./routes/orders');
const menuRoutes = require('./routes/menu');
const userRoutes = require('./routes/users');
const reportRoutes = require('./routes/reports');
const stockRoutes = require('./routes/stock');
const supplierRoutes = require('./routes/suppliers');
const employeeRoutes = require('./routes/employees');
const expenseRoutes = require('./routes/expenses');
const tableRoutes = require('./routes/tables');
const addonRoutes = require('./routes/addons');
const reviewRoutes = require('./routes/reviews');

const printerRoutes = require('./routes/printers');

app.use('/api/orders', orderRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/users', userRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/addons', addonRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/printers', printerRoutes);


// Database Cleanup Job (Runs every 24 hours)
// This keeps MongoDB light (under 512MB) by removing old paid orders already synced to Sheets
setInterval(async () => {
    try {
        const Order = require('./models/Order');
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const result = await Order.deleteMany({
            status: 'paid',
            timestamp: { $lt: thirtyDaysAgo }
        });

        if (result.deletedCount > 0) {
            console.log(`[Cleanup] Deleted ${result.deletedCount} old paid orders to save space.`);
        }

        // --- NEW: DAILY STATS RESET ---
        const SystemStats = require('./models/SystemStats');
        const now = new Date();
        const stats = await SystemStats.findOne({ id: 'main_stats' });

        if (stats && stats.lastResetDate) {
            const lastReset = new Date(stats.lastResetDate);
            if (lastReset.getDate() !== now.getDate()) {
                await SystemStats.updateOne(
                    { id: 'main_stats' },
                    { $set: { todayRevenue: 0, lastResetDate: now } }
                );
                console.log('[Cleanup] Reset todayRevenue for the new day.');
            }
        }
    } catch (err) {
        console.error('[Cleanup Error]:', err);
    }
}, 24 * 60 * 60 * 1000);

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Local Network Access: http://0.0.0.0:${PORT}`);
    console.log(`Tip: Use your computer's IP (e.g., 192.168.1.XX:${PORT}) to connect from other devices.`);
});

