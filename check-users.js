require('dotenv').config();
const mongoose = require('mongoose');

async function checkUsers() {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        const User = mongoose.model('User', new mongoose.Schema({ username: String }));
        const users = await User.find();
        console.log('--- Configured Users ---');
        users.forEach(u => console.log(u.username));
        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}
checkUsers();
