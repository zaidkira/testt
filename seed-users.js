require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/gambitafood';

const defaultUsers = [
    { username: 'serveur1', password: '12345', role: 'serveur', name: 'أحمد' },
    { username: 'serveur2', password: '12345', role: 'serveur', name: 'محمد' },
    { username: 'caissier', password: '12345', role: 'caissier', name: 'كريم' },
    { username: 'admin', password: 'admin', role: 'admin', name: 'المدير' },
];

async function seed() {
    try {
        await mongoose.connect(MONGODB_URI);
        console.log('Connected to MongoDB');

        for (const u of defaultUsers) {
            const exists = await User.findOne({ username: u.username });
            if (!exists) {
                await new User(u).save();
                console.log(`Created user: ${u.username}`);
            } else {
                console.log(`User already exists: ${u.username}`);
            }
        }

        console.log('Seeding completed');
        process.exit(0);
    } catch (err) {
        console.error('Seeding failed:', err);
        process.exit(1);
    }
}

seed();
