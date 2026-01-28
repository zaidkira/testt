const express = require('express');
const router = express.Router();
const MenuItem = require('../models/MenuItem');
const { syncMenuItemToSheet } = require('../config/sheets');

// Get all menu items
router.get('/', async (req, res) => {
    try {
        const items = await MenuItem.find();
        res.json(items);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Update or create menu items (Admin)
router.post('/', async (req, res) => {
    const item = new MenuItem(req.body);
    try {
        const newItem = await item.save();

        // Sync to Google Sheets
        await syncMenuItemToSheet(newItem);

        res.status(201).json(newItem);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Update a menu item (Admin)
router.patch('/:id', async (req, res) => {
    try {
        const item = await MenuItem.findById(req.params.id);
        if (!item) return res.status(404).json({ message: 'Item not found' });

        if (req.body.name) item.name = req.body.name;
        if (req.body.type) item.type = req.body.type;
        if (req.body.price) item.price = req.body.price;
        if (req.body.ingredients) item.ingredients = req.body.ingredients;

        const updatedItem = await item.save();

        // Sync to Google Sheets (you might want a separate sheet update function later)
        await syncMenuItemToSheet(updatedItem);

        res.json(updatedItem);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Delete a menu item (Admin)
router.delete('/:id', async (req, res) => {
    try {
        const item = await MenuItem.findByIdAndDelete(req.params.id);
        if (!item) return res.status(404).json({ message: 'Item not found' });
        res.json({ message: 'Item deleted and removed from menu' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;


