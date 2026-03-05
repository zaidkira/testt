require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cron = require('node-cron');
const { syncDailyStatsToSheet } = require('./config/sheets');
const MenuItem = require('./models/MenuItem');
const Addon = require('./models/Addon');
const Order = require('./models/Order');
const User = require('./models/User');
const Table = require('./models/Table');
const Printer = require('./models/Printer');
const SystemStats = require('./models/SystemStats');
const Employee = require('./models/Employee');

// 1. Initial Check for Security Secrets
if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
    console.error('FATAL ERROR: JWT_SECRET is not defined in production.');
    process.exit(1);
}

const app = express();
const server = http.createServer(app);

// 2. Secure Socket.io Configuration
const io = new Server(server, {
    cors: {
        origin: process.env.CLIENT_URL || "*",
        methods: ["GET", "POST"]
    }
});

// --- BI-DIRECTIONAL CLOUD SYNCHRONIZATION BRIDGE ---
const IS_CLOUD = !!process.env.RENDER || process.env.IS_CLOUD === 'true';
const CLOUD_URL = process.env.CLOUD_URL || "https://gambitafood.onrender.com";

let cloudSocket = null;

if (!IS_CLOUD) {
    const { io: cloudIoClient } = require('socket.io-client');
    console.log(`\n🔄 [Sync Bridge] Local Mode: Connecting to ${CLOUD_URL}...`);

    cloudSocket = cloudIoClient(CLOUD_URL, {
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 2000,
        transports: ['polling', 'websocket'],
        rejectUnauthorized: false
    });

    app.set('cloudSocket', cloudSocket);

    cloudSocket.on('connect', () => {
        console.log("✅ [Sync Bridge] Connected to Cloud Server.");
        cloudSocket.emit('join-room', 'staff');
        cloudSocket.emit('request-order-sync');
        cloudSocket.emit('request-menu-sync');
        cloudSocket.emit('request-addon-sync');
    });

    cloudSocket.on('connect_error', (err) => {
        console.log(`⚠️ [Sync Bridge] Cloud Connection Issue: ${err.message}`);
    });

    cloudSocket.on('order-sync-burst', async (orders) => {
        if (!Array.isArray(orders)) return;
        console.log(`📥 [Sync Bridge] Received burst of ${orders.length} orders to sync.`);
        for (const order of orders) {
            await handleRemoteOrder(order, 'sync-burst');
        }
    });

    cloudSocket.on('menu-sync-burst', async (items) => {
        if (!Array.isArray(items)) return;
        console.log(`📥 [Sync Bridge] Received burst of ${items.length} menu items to sync.`);
        for (const item of items) {
            try {
                await MenuItem.findByIdAndUpdate(item._id, item, { upsert: true });
            } catch (e) {
                console.error(`   [Sync Menu Error] ID ${item._id}:`, e.message);
            }
        }
        io.emit('menu-updated');
    });

    cloudSocket.on('addon-sync-burst', async (addons) => {
        if (!Array.isArray(addons)) return;
        console.log(`📥 [Sync Bridge] Received burst of ${addons.length} addons to sync.`);
        for (const addon of addons) {
            try {
                await Addon.findByIdAndUpdate(addon._id, addon, { upsert: true });
            } catch (e) {
                console.error(`   [Sync Addon Error] ID ${addon._id}:`, e.message);
            }
        }
        io.emit('menu-updated'); // Addons usually trigger menu refresh
    });

    const handleRemoteOrder = async (order, source) => {
        if (!order || order._isFromDesktop) return;

        console.log(`\n📦 [Sync Bridge] NEW EVENT FROM WEBSITE (${source})!`);
        console.log(`   Ticket #${order.ticketNumber} | Type: ${order.type} | Total: ${order.total} DA`);

        try {
            const Order = require('./models/Order');
            const exists = await Order.findOne({ _id: order._id });

            if (exists) {
                console.log(`   [Sync] Order ${order._id} already exists locally. Skipping save.`);
            } else {
                const newOrder = new Order({ ...order, _isFromCloud: true });
                await newOrder.save();
                console.log(`   [Sync] Order successfully saved to local database.`);
            }

            const localUpdate = { ...order, _isFromCloud: true };
            io.emit('order-received', localUpdate);
            io.to('staff').emit('order-received', localUpdate);
            io.emit('order-updated');

        } catch (e) {
            console.error('   [Sync DB Error]:', e.message);
        }

        try {
            const { printToKitchen } = require('./routes/printers');
            await printToKitchen({
                ...order,
                tableId: order.tableId || (order.type === 'delivery' ? 'توصيل' : 'سفري'),
                serveur: order.serveurName || order.clientInfo?.name || 'موقع الويب',
                req: { app: { get: () => io } }
            });
        } catch (e) { console.error('   [Sync Print Error]:', e.message); }
    };

    cloudSocket.on('order-received', (o) => handleRemoteOrder(o, 'order-received'));
    cloudSocket.on('new-order', (o) => handleRemoteOrder(o, 'new-order'));

    ['order-updated', 'table-updated', 'menu-updated', 'stock-updated', 'employees-updated'].forEach(event => {
        cloudSocket.on(event, async (data) => {
            if (data && data._isFromDesktop) return;
            console.log(`♻️ [Sync Bridge] Relaying ${event} from Cloud to Local UI`);

            if (event === 'menu-updated' && data && data._id) {
                try {
                    await MenuItem.findByIdAndUpdate(data._id, data, { upsert: true });
                } catch (e) { console.error('Menu relay save error:', e.message); }
            }

            io.emit(event, { ...data, _isFromCloud: true });
        });
    });

    cloudSocket.on('remote-print', async (payload) => {
        const { printer, data } = payload;
        console.log(`\n🖨️ [Sync Bridge] REMOTE PRINT REQUEST: ${data.title || 'Order'}`);
        try {
            const { executeDirectPrint } = require('./routes/printers');
            await executeDirectPrint(printer, data);
            console.log(`   ✅ [Sync Bridge] Remote print successful.`);
        } catch (err) {
            console.error(`   ❌ [Sync Bridge] Remote print failed:`, err.message);
        }
    });

    // Manual Sync Hub heartbeats
    setInterval(() => {
        if (cloudSocket?.connected) {
            console.log(`📡 [Sync Bridge] Status: Online`);
        } else {
            console.log(`📡 [Sync Bridge] Status: Offline (Connecting...)`);
        }
    }, 60000);
}

// RELAY: LOCAL -> CLOUD (Mirroring)
const originalEmit = io.emit.bind(io);
io.emit = (event, data, ...args) => {
    originalEmit(event, data, ...args);

    const syncEvents = ['order-received', 'order-updated', 'table-updated', 'menu-updated', 'stock-updated', 'employees-updated'];
    if (syncEvents.includes(event) && (!data || !data._isFromCloud)) {
        if (!IS_CLOUD && cloudSocket && cloudSocket.connected) {
            console.log(`📤 [Sync Bridge] RELAYING LOCAL -> CLOUD: ${event}`);

            let payload = { _isFromDesktop: true };
            if (data && typeof data === 'object') {
                const rawData = (typeof data.toObject === 'function') ? data.toObject() : data;
                payload = { ...rawData, ...payload };
            }

            const cloudEvent = (event === 'order-received') ? 'new-order' : event;
            cloudSocket.emit(cloudEvent, payload);
        }
    }
};

io.on('connection', (socket) => {
    socket.on('join-room', (roomName) => {
        socket.join(roomName);
    });

    socket.on('request-order-sync', async () => {
        if (IS_CLOUD) {
            try {
                const pendingOrders = await Order.find({ status: 'pending' }).sort({ timestamp: -1 }).limit(20);
                socket.emit('order-sync-burst', pendingOrders);
            } catch (err) { console.error('Sync error:', err.message); }
        }
    });

    socket.on('request-menu-sync', async () => {
        if (IS_CLOUD) {
            try {
                const items = await MenuItem.find();
                socket.emit('menu-sync-burst', items);
            } catch (err) { console.error('Sync error:', err.message); }
        }
    });

    socket.on('request-addon-sync', async () => {
        if (IS_CLOUD) {
            try {
                const addons = await Addon.find();
                socket.emit('addon-sync-burst', addons);
            } catch (err) { console.error('Sync error:', err.message); }
        }
    });

    socket.on('new-order', async (order) => {
        io.to('staff').emit('order-received', order);
        if (IS_CLOUD) {
            // Save desktop orders to cloud database
            try {
                const Order = require('./models/Order');
                const exists = await Order.findOne({ _id: order._id });

                if (!exists) {
                    const newOrder = new Order({ ...order, _isFromDesktop: true });
                    await newOrder.save();
                    console.log(`📥 [Cloud] Saved desktop order #${order.ticketNumber} to database`);
                } else {
                    console.log(`📥 [Cloud] Order ${order._id} already exists, skipping save`);
                }
            } catch (err) {
                console.error('❌ [Cloud] Error saving desktop order:', err.message);
            }

            socket.broadcast.emit('order-received', { ...order, _isFromDesktop: true });
        }
    });

    socket.on('order-updated', async (data) => {
        if (IS_CLOUD && data && data._isFromDesktop) {
            // Update desktop order changes in cloud database
            try {
                const Order = require('./models/Order');
                const { _id, ...updateData } = data;

                if (_id) {
                    await Order.findByIdAndUpdate(_id, updateData, { new: true });
                    console.log(`🔄 [Cloud] Updated desktop order ${_id} in database`);
                }
            } catch (err) {
                console.error('❌ [Cloud] Error updating desktop order:', err.message);
            }
        }

        // Broadcast to all connected clients
        io.emit('order-updated', data);
    });
});

app.set('socketio', io);

// Security Middlewares
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            "default-src": ["'self'"],
            "script-src": ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
            "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            "font-src": ["'self'", "https://fonts.gstatic.com", "data:", "https://r2cdn.perplexity.ai"],
            "img-src": ["'self'", "data:", "blob:", "https:"],
            "connect-src": ["'self'", "http://localhost:*", "http://127.0.0.1:*", "ws://localhost:*", "ws://127.0.0.1:*", "https://*.onrender.com"],
        },
    },
}));
app.use(cors({ origin: "*", credentials: true }));

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 200, standardHeaders: true, legacyHeaders: false });
app.use('/api/users/login', apiLimiter);
app.use(express.json({ limit: '50mb' }));

// Database connection & Seeding
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/gambitafood';
mongoose.connect(MONGODB_URI)
    .then(async () => {
        console.log('[Database] Connected Successfully');

        // Seeding Logic
        try {
            // 👇 --- إعدادات المدير (Admin) --- 👇
            // يمكنك تغيير اسم المستخدم وكلمة المرور من هنا
            const adminCredentials = {
                username: 'wissamgombita', // اسم المستخدم
                password: 'dardarkom', // كلمة المرور
                role: 'admin',
                name: 'المدير وسام'
            };

            const existingAdmin = await User.findOne({ role: 'admin' });

            if (!existingAdmin) {
                // إنشاء المدير لأول مرة إذا لم يكن موجوداً
                await User.create(adminCredentials);
                console.log('✅ [Database] Admin user created successfully.');
            } else {
                // تحديث بيانات المدير الموجود لتطابق الإعدادات الجديدة
                existingAdmin.username = adminCredentials.username;
                existingAdmin.password = adminCredentials.password;
                existingAdmin.name = adminCredentials.name;
                await existingAdmin.save();
                console.log(`✅ [Database] Admin credentials updated: ${adminCredentials.username}`);
            }
            const tableCount = await Table.countDocuments();
            if (tableCount === 0) {
                // 15 Regular Tables (1-15)
                const regularTables = Array.from({ length: 15 }, (_, i) => ({ number: i + 1, status: 'available' }));
                // 15 Safari Tables (101-115)
                const safariTables = Array.from({ length: 15 }, (_, i) => ({ number: i + 101, status: 'available' }));
                await Table.insertMany([...regularTables, ...safariTables]);
                console.log('✅ [Database] Tables seeded successfully (15 Normal + 15 Safari).');
            } else if (tableCount < 30) {
                // If only regular tables exist, add safari tables
                const exists101 = await Table.findOne({ number: 101 });
                if (!exists101) {
                    const safariTables = Array.from({ length: 15 }, (_, i) => ({ number: i + 101, status: 'available' }));
                    await Table.insertMany(safariTables);
                    console.log('✅ [Database] Safari tables added to existing database.');
                }
            }
            if (await Printer.countDocuments() === 0) {
                await Printer.insertMany([
                    { id: 'sandwich', name: 'طابعة السندويتش', ip: '192.168.1.100', port: 9100, enabled: true, productTypes: ['sandwich'] },
                    { id: 'shawarma', name: 'طابعة الشاورما', ip: '192.168.1.101', port: 9100, enabled: true, productTypes: ['shawarma'] },
                    { id: 'central', name: 'الطابعة المركزية', ip: '127.0.0.1', port: 9100, enabled: true, productTypes: ['sandwich', 'shawarma', 'tacos', 'burger', 'pizza', 'plate', 'drink', 'side', 'dessert', 'other', 'total'] }
                ]);
            }
        } catch (e) { console.error('[Seed Error]', e); }

        startHttpServer();
    })
    .catch(err => {
        console.error('[Database] Connection Error:', err.message);
        setTimeout(() => process.exit(1), 5000);
    });

// Routes
app.get('/api/sync/trigger', async (req, res) => {
    const cloudSocket = app.get('cloudSocket');
    if (cloudSocket && cloudSocket.connected) {
        console.log('🔄 [Manual Sync] Requesting full sync from Cloud...');
        cloudSocket.emit('request-order-sync');
        cloudSocket.emit('request-menu-sync');
        cloudSocket.emit('request-addon-sync');
        res.json({ success: true, message: 'Sync triggered' });
    } else {
        // Even if bridge is disconnected, we return 200 to not break frontend, but log it
        console.log('⚠️ [Manual Sync] Bridge not connected, sync deferred.');
        res.status(503).json({ success: false, message: 'Cloud sync bridge not connected' });
    }
});

const routeNames = ['orders', 'menu', 'users', 'reports', 'stock', 'suppliers', 'employees', 'expenses', 'tables', 'addons', 'reviews', 'printers'];
routeNames.forEach(r => app.use(`/api/${r}`, require(`./routes/${r}`)));

console.log('✨ [Server] Starting application in ' + (IS_CLOUD ? 'CLOUD' : 'LOCAL') + ' mode...');

// Static Files & SPA Routing
const staticPath = [path.join(__dirname, '../gambitafood-master/dist'), path.join(__dirname, '../app/gambitafood-master/dist')].find(p => require('fs').existsSync(p));
if (staticPath) {
    app.use(express.static(staticPath));
    app.use((req, res, next) => {
        if (req.path.startsWith('/api')) return next();
        res.sendFile(path.join(staticPath, 'index.html'));
    });
}

// Maintenance Job
const resetDailyStats = async () => {
    try {
        const SystemStats = require('./models/SystemStats');
        await SystemStats.findOneAndUpdate(
            { id: 'main_stats' },
            { $set: { todayRevenue: 0 } },
            { upsert: true }
        );
        console.log('[Maintenance] Daily stats reset.');
    } catch (e) {
        console.error('[Maintenance Error]', e);
    }
};

// ✅ الحضور التلقائي اليومي للموظفين (كل يوم الساعة 6 صباحاً)
const autoMarkAttendance = async () => {
    try {
        const Employee = require('./models/Employee');
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const employees = await Employee.find();
        let marked = 0;

        for (const emp of employees) {
            const hasToday = emp.attendance.some(a => {
                const attDate = new Date(a.date);
                attDate.setHours(0, 0, 0, 0);
                return attDate.getTime() === today.getTime();
            });

            if (!hasToday) {
                emp.attendance.push({
                    date: today,
                    present: true,
                    paid: false
                });
                await emp.save();
                marked++;
            }
        }

        if (marked > 0) {
            console.log(`✅ [Auto Attendance] تم تسجيل الحضور لـ ${marked} موظف`);
        }
    } catch (e) {
        console.error('❌ [Auto Attendance Error]', e.message);
    }
};

// تشغيل الحضور التلقائي كل 24 ساعة (الساعة 6 صباحاً)
const scheduleAutoAttendance = () => {
    const now = new Date();
    const scheduledTime = new Date();
    scheduledTime.setHours(6, 0, 0, 0);

    if (now > scheduledTime) {
        scheduledTime.setDate(scheduledTime.getDate() + 1);
    }

    const timeUntilFirst = scheduledTime - now;

    setTimeout(() => {
        autoMarkAttendance();
        setInterval(() => {
            autoMarkAttendance();
        }, 24 * 60 * 60 * 1000);
    }, timeUntilFirst);

    console.log(`⏰ [Auto Attendance] مجدول للتشغيل في ${scheduledTime.toLocaleString('ar-DZ')}`);
};

scheduleAutoAttendance();

// --- AUTOMATIC DATABASE CLEANUP (AGGRESSIVE - KEEP 3 DAYS ONLY) ---
// User requested: Keep only ~2 days of history locally (for speed/space), 
// rely on Google Sheets for long-term archiving.
const checkDatabaseSizeAndCleanup = async () => {
    try {
        const stats = await mongoose.connection.db.stats();
        const currentSize = stats.dataSize + stats.indexSize;
        const sizeMB = (currentSize / (1024 * 1024)).toFixed(2);

        console.log(`📊 [DB Maintenance] Current Size: ${sizeMB} MB`);

        // Strict Cleanup: Delete paid/cancelled orders older than 3 days
        const dateThreshold = new Date();
        dateThreshold.setDate(dateThreshold.getDate() - 3);
        dateThreshold.setHours(0, 0, 0, 0);

        console.log(`🔍 [DB Debug] Cleanup Threshold Date: ${dateThreshold.toISOString()}`);
        console.log(`🔍 [DB Debug] Current Time: ${new Date().toISOString()}`);

        const deleteResult = await Order.deleteMany({
            status: { $in: ['paid', 'cancelled'] },
            timestamp: { $lt: dateThreshold }
        });

        if (deleteResult.deletedCount > 0) {
            console.log(`   🧹 [Cleanup] Deleted ${deleteResult.deletedCount} old orders.`);
        } else {
            console.log(`   ✅ [Cleanup] No old orders to delete.`);
        }

    } catch (err) {
        console.error('❌ [DB Maintenance Error]', err.message);
    }
};

// Run cleanup check every 24 hours
setInterval(checkDatabaseSizeAndCleanup, 24 * 60 * 60 * 1000);
// DISABLE STARTUP CLEANUP TEMPORARILY FOR DEBUGGING
// setTimeout(checkDatabaseSizeAndCleanup, 30000);

// Table Reconciliation
const { reconcileTables } = require('./routes/tables');
setInterval(() => {
    const io = app.get('socketio');
    if (io) reconcileTables(io);
}, 5 * 60 * 1000);

// --- DAILY RESET CRON JOB (3:00 AM) ---
try {
    // Run at 3:00 AM Algiers time
    cron.schedule('0 3 * * *', async () => {
        console.log('⏰ [Daily Reset] Running scheduled task at 3:00 AM (Algiers)...');
        try {
            // 1. Backup final stats to Google Sheets BEFORE reset
            const stats = await SystemStats.findOne({ id: 'main_stats' });
            if (stats) {
                console.log('   📊 [Daily Reset] Backing up daily stats to Google Sheets...');
                await syncDailyStatsToSheet(stats).catch(err => console.error('   ❌ [Sheets Backup Error]', err.message));
            }

            // 2. Archive active orders
            const archiveResult = await Order.updateMany(
                { archived: { $ne: true } },
                { $set: { archived: true } }
            );
            console.log(`   🧹 [Daily Reset] Archived ${archiveResult.modifiedCount} orders.`);

            // 3. Clear Tables
            await Table.updateMany({}, { status: 'available' });
            console.log('   🧹 [Daily Reset] All active tables cleared.');

            // 4. Reset Daily Stats
            await SystemStats.findOneAndUpdate({ id: 'main_stats' }, {
                $set: { todayRevenue: 0, todayCount: 0, totalOrdersCount: 0 }
            });
            console.log('   🧹 [Daily Reset] Daily statistics reset to 0.');

            // 5. Notify Clients
            const appIo = app.get('socketio');
            if (appIo) {
                console.log('   📡 [Daily Reset] Broadcasting reset event...');
                appIo.emit('daily-reset');
                appIo.emit('stats-updated');
                appIo.emit('table-updated');
                appIo.emit('order-updated');
                appIo.emit('menu-updated'); // Force refresh for any cached states
            }

        } catch (err) {
            console.error('❌ [Daily Reset] Failed:', err.message);
        }
    }, {
        scheduled: true,
        timezone: "Africa/Algiers"
    });
    console.log('✅ [Cron] Daily reset job scheduled for 3:00 AM (Algiers).');
} catch (e) {
    console.warn('⚠️ [Cron] node-cron not found or failed to load:', e.message);
}

function startHttpServer() {
    const PORT = process.env.PORT || 5000;
    server.listen(PORT, '0.0.0.0', () => {
        console.log(`🚀 [Server] Running on port ${PORT}`);

        // --- SELF-PING (FREE RENDER WAKE-UP) ---
        // Keeps the server "hot" by pinging itself every 14 minutes (Render sleeps after 15m idle)
        if (IS_CLOUD) {
            console.log('⏰ [Self-Ping] Activated for Cloud environment.');
            const pingInterval = 14 * 60 * 1000; // 14 minutes

            // Wait for server to fully start
            setTimeout(() => {
                const myUrl = process.env.CLOUD_URL || `http://localhost:${PORT}`;
                console.log(`⏰ [Self-Ping] Will ping ${myUrl} every 14 minutes.`);

                setInterval(() => {
                    const protocol = myUrl.startsWith('https') ? require('https') : require('http');
                    protocol.get(myUrl, (res) => {
                        console.log(`⏰ [Self-Ping] Ping sent to ${myUrl}. Status: ${res.statusCode}`);
                    }).on('error', (err) => {
                        console.error(`❌ [Self-Ping] Failed: ${err.message}`);
                    });
                }, pingInterval);
            }, 10000); // Start 10s after listen
        }
    });
}
