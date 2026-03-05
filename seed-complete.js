require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const MenuItem = require('./models/MenuItem');
const Table = require('./models/Table');
const Addon = require('./models/Addon');

const defaultUsers = [
    { username: 'serveur1', password: '1234', role: 'serveur', name: 'سارفور 1' },
    { username: 'serveur2', password: '1234', role: 'serveur', name: 'سارفور 2' },
    { username: 'caissier', password: '1234', role: 'caissier', name: 'كاشي' },
    { username: 'admin', password: 'admin', role: 'admin', name: 'المدير' },
];

const defaultMenuItems = [
    { name: 'سندويتش دجاج', type: 'sandwich', price: 350, ingredients: ['خبز', 'دجاج', 'خضار'] },
    { name: 'سندويتش غنمي', type: 'sandwich', price: 450, ingredients: ['خبز', 'لحم', 'خضار'] },
    { name: 'سندويتش ميكس', type: 'sandwich', price: 400, ingredients: ['خبز', 'دجاج', 'لحم'] },
    { name: 'شاورما دجاج (قرص)', type: 'shawarma', price: 400, ingredients: ['خبز', 'دجاج', 'صلصة'] },
    { name: 'شاورما دجاج (صحن)', type: 'shawarma', price: 800, ingredients: ['دجاج', 'خضار', 'بطاطا'] },
    { name: 'عصير برتقال طبيعي', type: 'drink', price: 200 },
    { name: 'ماء معدني', type: 'drink', price: 50 },
    { name: 'كوكاكولا', type: 'drink', price: 100 },
    { name: 'حمود بوعلام', type: 'drink', price: 100 },
];

const defaultAddons = [
    { name: 'مايونيز', type: 'free', category: 'sauce' },
    { name: 'هريسة', type: 'free', category: 'sauce' },
    { name: 'كاتشاب', type: 'free', category: 'sauce' },
    { name: 'صلصة ثوم', type: 'free', category: 'sauce' },
    { name: 'جبن إضافي', type: 'paid', price: 50, category: 'cheese' },
    { name: 'بيض', type: 'paid', price: 40, category: 'other' },
    { name: 'بطاطا إضافية', type: 'paid', price: 100, category: 'other' },
];

const defaultTables = Array.from({ length: 12 }, (_, i) => ({
    number: i + 1,
    status: 'available'
}));

async function seed() {
    try {
        const MONGODB_URI = process.env.MONGODB_URI;
        if (!MONGODB_URI) {
            console.error('MONGODB_URI is not defined in .env');
            process.exit(1);
        }

        await mongoose.connect(MONGODB_URI, {
            serverSelectionTimeoutMS: 30000, // 30 seconds
            connectTimeoutMS: 30000,
        });
        console.log('Connected to MongoDB for complete seeding...');

        // Clear existing data
        await User.deleteMany({});
        await MenuItem.deleteMany({});
        await Table.deleteMany({});
        await Addon.deleteMany({});

        // Insert default data
        await User.insertMany(defaultUsers);
        await MenuItem.insertMany(defaultMenuItems);
        await Table.insertMany(defaultTables);
        await Addon.insertMany(defaultAddons);

        console.log('Database seeded successfully with:');
        console.log('- Users (admin/admin, caissier/1234, serveur1/1234)');
        console.log('- Menu Items (Sandwiches, Shawarma, Drinks)');
        console.log('- Tables (1 to 12)');
        console.log('- Addons (Sauces and Paid extras)');

        process.exit(0);
    } catch (err) {
        console.error('Seeding error:', err);
        process.exit(1);
    }
}

seed();
