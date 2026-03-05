require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const MenuItem = require('./models/MenuItem');

const defaultUsers = [
    { username: 'serveur1', password: '1234', role: 'serveur', name: 'أحمد' },
    { username: 'serveur2', password: '1234', role: 'serveur', name: 'محمد' },
    { username: 'caissier', password: '1234', role: 'caissier', name: 'كريم' },
    { username: 'admin', password: 'admin', role: 'admin', name: 'المدير' },
];

const defaultMenuItems = [
    { name: 'سندويتش دجاج', type: 'sandwich', price: 25, ingredients: ['مطلوع', 'دجاج', 'خضار'] },
    { name: 'سندويتش لحم', type: 'sandwich', price: 30, ingredients: ['مطلوع', 'لحم', 'خضار'] },
    { name: 'شاورما دجاج', type: 'shawarma', price: 35, ingredients: ['خبز', 'دجاج', 'صلصة'] },
    { name: 'شاورما لحم', type: 'shawarma', price: 40, ingredients: ['خبز', 'لحم', 'صلصة'] },
    { name: 'عصير برتقال', type: 'drink', price: 10 },
    { name: 'ماء', type: 'drink', price: 5 },
    { name: 'كوكاكولا', type: 'drink', price: 8 },
];

async function seed() {
    try {
        const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/gambitafood';
        await mongoose.connect(MONGODB_URI);
        console.log('Connected to MongoDB for seeding...');

        // Clear existing data
        await User.deleteMany({});
        await MenuItem.deleteMany({});

        // Insert default data
        await User.insertMany(defaultUsers);
        await MenuItem.insertMany(defaultMenuItems);

        console.log('Database seeded successfully with default users and menu items!');
        process.exit(0);
    } catch (err) {
        console.error('Seeding error:', err);
        process.exit(1);
    }
}

seed();
