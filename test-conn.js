require('dotenv').config();
const mongoose = require('mongoose');

async function test() {
    try {
        console.log('Testing connection to:', process.env.MONGODB_URI.split('@')[1]);
        await mongoose.connect(process.env.MONGODB_URI, {
            serverSelectionTimeoutMS: 5000
        });
        console.log('Successfully connected!');
        process.exit(0);
    } catch (err) {
        console.error('Connection failed:', err.message);
        process.exit(1);
    }
}
test();
