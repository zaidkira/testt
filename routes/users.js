const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { syncUserToSheet } = require('../config/sheets');

// Get all users
router.get('/', async (req, res) => {
    try {
        const users = await User.find().select('-password'); // Don't send passwords
        res.json(users);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Create a new user (Registration)
router.post('/', async (req, res) => {
    // Default to 'client' if no role is specified (for outside users)
    const userData = { ...req.body };
    if (!userData.role) userData.role = 'client';

    const user = new User(userData);
    try {
        const newUser = await user.save();

        // Sync to Google Sheets
        await syncUserToSheet(newUser);

        const userResponse = newUser.toObject();
        delete userResponse.password;

        res.status(201).json(userResponse);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Login Route
router.post('/login', async (req, res) => {
    const { username, password } = req.body;
    console.log(`Login attempt: username="${username}", password="${password}"`);
    try {
        const user = await User.findOne({ username, password });
        if (!user) {
            console.log(`Login failed for username="${username}"`);
            return res.status(401).json({ message: 'Invalid username or password' });
        }
        console.log(`Login successful for username="${username}"`);

        const userResponse = user.toObject();
        delete userResponse.password;

        res.json({
            message: 'Login successful',
            user: userResponse
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});


// Update user
router.patch('/:id', async (req, res) => {
    try {
        const user = await User.findById(req.params.id);

        if (req.body.username) user.username = req.body.username;
        if (req.body.name) user.name = req.body.name;
        if (req.body.role) user.role = req.body.role;
        if (req.body.phone) user.phone = req.body.phone;
        if (req.body.address) user.address = req.body.address;
        if (req.body.password) user.password = req.body.password;

        const updatedUser = await user.save();

        const userResponse = updatedUser.toObject();
        delete userResponse.password;

        res.json(userResponse);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Delete user
router.delete('/:id', async (req, res) => {
    try {
        await User.findByIdAndDelete(req.params.id);
        res.json({ message: 'User deleted' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;
