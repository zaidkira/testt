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
    console.log('[Menu Route] Creating new item:', req.body);
    const item = new MenuItem(req.body);
    try {
        const newItem = await item.save();
        console.log('[Menu Route] Saved successfully:', newItem._id);

        // Sync to Google Sheets
        syncMenuItemToSheet(newItem).catch(err => console.error('[Menu Sheets Sync Error]', err));

        const io = req.app.get('socketio');
        if (io) io.emit('menu-updated');

        res.status(201).json(newItem);
    } catch (err) {
        console.error('[Menu Route] Create error:', err.message);
        res.status(400).json({ message: err.message });
    }
});

// Update a menu item (Admin) - Support both PUT and PATCH
router.put('/:id', async (req, res) => {
    console.log('[Menu Route] Updating item (PUT):', req.params.id, req.body);
    try {
        const updatedItem = await MenuItem.findByIdAndUpdate(
            req.params.id,
            { $set: req.body },
            { new: true, runValidators: true }
        );

        if (!updatedItem) return res.status(404).json({ message: 'Item not found' });

        // Sync to Google Sheets
        syncMenuItemToSheet(updatedItem).catch(err => console.error('[Menu Sheets Sync Error]', err));

        const io = req.app.get('socketio');
        if (io) io.emit('menu-updated');

        res.json(updatedItem);
    } catch (err) {
        console.error('[Menu Route] Update error:', err.message);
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
        syncMenuItemToSheet(updatedItem).catch(err => console.error('[Menu Sheets Sync Error]', err));

        const io = req.app.get('socketio');
        if (io) io.emit('menu-updated');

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
        const io = req.app.get('socketio');
        if (io) io.emit('menu-updated');

        res.json({ message: 'Item deleted and removed from menu' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;


