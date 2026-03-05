require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const bcrypt = require('bcryptjs');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/gambitafood';

async function fixAdmin() {
    try {
        await mongoose.connect(MONGODB_URI);
        console.log('Connected to MongoDB');

        const user = await User.findOne({ username: 'admin' });
        if (user) {
            console.log('Found admin user.');

            // Force update password
            user.password = 'admin';
            user.markModified('password'); // CRITICAL: This ensures the pre-save hook runs even if the value looks same

            await user.save();
            console.log('Admin password updated and hashed.');

            // Verify
            const verifiedUser = await User.findOne({ username: 'admin' });
            const isMatch = await bcrypt.compare('admin', verifiedUser.password);
            console.log('Verification match:', isMatch);
        } else {
            console.log('Admin user not found. Creating...');
            const newUser = new User({
                username: 'admin',
                password: 'admin',
                role: 'admin',
                name: 'المدير'
            });
            await newUser.save();
            console.log('Admin created.');
        }

        process.exit(0);
    } catch (err) {
        console.error('Error:', err);
        process.exit(1);
    }
}

fixAdmin();
