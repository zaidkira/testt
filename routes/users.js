const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const validator = require('validator');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { syncUserToSheet } = require('../config/sheets');

const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_change_me_in_prod';

// Helper to generate token
const generateToken = (user) => {
    return jwt.sign(
        { id: user._id, role: user.role, username: user.username },
        JWT_SECRET,
        { expiresIn: '24h' }
    );
};

// Get all users (Admin or Caissier)
router.get('/', auth(['admin', 'caissier']), async (req, res) => {
    try {
        const users = await User.find().select('-password');
        res.json(users);
    } catch (err) {
        res.status(500).json({ message: 'Internal server error' });
    }
});

// Create a new user (Registration) - Public or Admin
router.post('/', async (req, res) => {
    let { username, password, role, name, phone, address } = req.body;

    // 1. Sanitize & Basic Validation
    if (!username || !password || !name) {
        return res.status(400).json({ message: 'Username, password and name are required' });
    }

    username = validator.escape(username.trim().toLowerCase());

    // Only admins can create other roles
    if (role && role !== 'client') {
        const authHeader = req.headers.authorization;
        if (!authHeader) return res.status(403).json({ message: 'Only admins can create staff' });

        try {
            const decoded = jwt.verify(authHeader.split(' ')[1], JWT_SECRET);
            if (decoded.role !== 'admin') return res.status(403).json({ message: 'Permission denied' });
        } catch (e) {
            return res.status(401).json({ message: 'Invalid token' });
        }
    } else {
        role = 'client';
    }

    // Client username is phone number
    if (role === 'client' && phone) {
        username = phone.trim();
    }

    try {
        const user = new User({ username, password, role, name, phone, address });
        await user.save();

        const token = generateToken(user);
        const userResponse = user.toObject();
        delete userResponse.password;

        // Background sync
        syncUserToSheet(user).catch(err => console.error('Sheet sync failed:', err));

        res.status(201).json({ user: userResponse, token });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(400).json({ message: 'Username or phone already exists' });
        }
        res.status(400).json({ message: err.message });
    }
});

// Secure Login Route with Account Lockout
router.post('/login', async (req, res) => {
    let { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ message: 'Username and password required' });

    username = username.trim().toLowerCase();

    try {
        const user = await User.findOne({ username });

        if (!user) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        // Check if locked
        if (user.isLocked) {
            return res.status(423).json({
                message: `Account is locked. Please try again after ${new Date(user.lockUntil).toLocaleTimeString()}`
            });
        }

        const isMatch = await user.comparePassword(password);

        if (!isMatch) {
            await user.incLoginAttempts();
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        // Reset login attempts on success
        await user.updateOne({ $set: { loginAttempts: 0 }, $unset: { lockUntil: 1 } });

        const token = generateToken(user);
        const userResponse = user.toObject();
        delete userResponse.password;

        res.json({
            message: 'Login successful',
            user: userResponse,
            token
        });

    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ message: 'Server error during login' });
    }
});

// Update user (Own profile or Admin)
router.patch('/:id', auth(), async (req, res) => {
    try {
        // Only Admin or the user themselves can update
        if (req.user.role !== 'admin' && req.user.id !== req.params.id) {
            return res.status(403).json({ message: 'Permission denied' });
        }

        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ message: 'User not found' });

        const allowedUpdates = ['name', 'phone', 'address', 'password'];
        if (req.user.role === 'admin') allowedUpdates.push('role', 'username');

        Object.keys(req.body).forEach(key => {
            if (allowedUpdates.includes(key)) user[key] = req.body[key];
        });

        await user.save();
        const userResponse = user.toObject();
        delete userResponse.password;
        res.json(userResponse);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Delete user (Admin only)
router.delete('/:id', auth('admin'), async (req, res) => {
    try {
        await User.findByIdAndDelete(req.params.id);
        res.json({ message: 'User deleted' });
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

// Verify Admin PIN (For manual overrides)
router.post('/verify-admin-pin', async (req, res) => {
    try {
        const { pin } = req.body;
        if (!pin) return res.status(400).json({ success: false, message: 'PIN required' });

        const admins = await User.find({ role: 'admin' });
        for (const admin of admins) {
            const isMatch = await admin.comparePassword(pin);
            if (isMatch) return res.json({ success: true });
        }
        res.json({ success: false, message: 'Invalid PIN' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
