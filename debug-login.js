require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const bcrypt = require('bcryptjs');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/gambitafood';

async function debugLogin() {
    try {
        await mongoose.connect(MONGODB_URI);
        console.log('Connected to MongoDB');

        const username = 'admin';
        const password = 'admin';

        const user = await User.findOne({ username });
        if (!user) {
            console.log('User not found!');
        } else {
            console.log('User found:', user.username);
            console.log('Stored Hash:', user.password);

            const isMatch = await bcrypt.compare(password, user.password);
            console.log(`Password '${password}' match result:`, isMatch);

            if (!isMatch) {
                // Let's try to reset it again explicitly here to be sure
                console.log('Attempting to reset password...');
                user.password = password; // Request plaintext, pre-save hook will hash
                await user.save();
                console.log('Password reset and saved.');

                const newUser = await User.findOne({ username });
                const newMatch = await bcrypt.compare(password, newUser.password);
                console.log(`New password match result:`, newMatch);
            }
        }
        process.exit(0);
    } catch (err) {
        console.error('Error:', err);
        process.exit(1);
    }
}

debugLogin();
