const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: { type: String, enum: ['serveur', 'caissier', 'admin', 'client'], required: true },
    name: { type: String, required: true },
    phone: String,
    address: String,
});

module.exports = mongoose.model('User', UserSchema);
