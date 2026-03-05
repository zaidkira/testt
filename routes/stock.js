const express = require('express');
const router = express.Router();
const StockItem = require('../models/StockItem');
const { syncStockToSheet } = require('../config/sheets');

router.get('/', async (req, res) => {
    try {
        const items = await StockItem.find();
        res.json(items);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

router.post('/', async (req, res) => {
    const item = new StockItem(req.body);
    try {
        const newItem = await item.save();
        syncStockToSheet(newItem).catch(err => console.error('Stock sheet sync failed:', err)); // Background sync
        res.status(201).json(newItem);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

router.patch('/:id', async (req, res) => {
    try {
        const item = await StockItem.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (item) {
            syncStockToSheet(item).catch(err => console.error('Stock sheet sync failed:', err));
        }
        res.json(item);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

router.delete('/:id', async (req, res) => {
    try {
        await StockItem.findByIdAndDelete(req.params.id);
        res.json({ message: 'Stock item deleted' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;
