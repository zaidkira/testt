const express = require('express');
const router = express.Router();
const Addon = require('../models/Addon');

// Get all addons
router.get('/', async (req, res) => {
    try {
        const addons = await Addon.find();
        res.json(addons);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Add an addon
router.post('/', async (req, res) => {
    const addon = new Addon({
        name: req.body.name,
        type: req.body.type,
        price: req.body.price,
        category: req.body.category
    });

    try {
        const newAddon = await addon.save();
        res.status(201).json(newAddon);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Update an addon
router.patch('/:id', async (req, res) => {
    try {
        const updatedAddon = await Addon.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(updatedAddon);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Delete an addon
router.delete('/:id', async (req, res) => {
    try {
        await Addon.findByIdAndDelete(req.params.id);
        res.json({ message: 'Addon deleted' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;
