const express = require('express');
const router = express.Router();
const Supplier = require('../models/Supplier');
const { syncSupplierToSheet } = require('../config/sheets');

router.get('/', async (req, res) => {
    try {
        const suppliers = await Supplier.find();
        res.json(suppliers);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

router.post('/', async (req, res) => {
    const supplier = new Supplier(req.body);
    try {
        const newSupplier = await supplier.save();
        syncSupplierToSheet(newSupplier).catch(err => console.error('Supplier sheet sync failed:', err)); // Background sync
        res.status(201).json(newSupplier);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

router.put('/:id', async (req, res) => {
    try {
        const supplier = await Supplier.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (supplier) {
            syncSupplierToSheet(supplier).catch(err => console.error('Supplier sheet sync failed:', err));
        }
        res.json(supplier);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

module.exports = router;
