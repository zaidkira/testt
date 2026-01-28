const express = require('express');
const router = express.Router();
const Table = require('../models/Table');

// Get all tables
router.get('/', async (req, res) => {
    try {
        const tables = await Table.find().sort({ number: 1 });
        // If no tables in DB, create initial 15 tables
        if (tables.length === 0) {
            const initialTables = [];
            for (let i = 1; i <= 15; i++) {
                initialTables.push({ number: i, status: 'available' });
            }
            const created = await Table.insertMany(initialTables);
            return res.json(created);
        }
        res.json(tables);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Update table status
router.patch('/:number', async (req, res) => {
    try {
        const table = await Table.findOneAndUpdate(
            { number: req.params.number },
            { status: req.body.status },
            { new: true }
        );

        // Notify all clients via socket
        const io = req.app.get('socketio');
        if (io) {
            io.emit('table-updated', table);
        }

        res.json(table);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Add a table
router.post('/', async (req, res) => {
    try {
        const lastTable = await Table.findOne().sort({ number: -1 });
        const newNumber = (lastTable ? lastTable.number : 0) + 1;
        const table = new Table({ number: newNumber, status: 'available' });
        const newTable = await table.save();
        res.status(201).json(newTable);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// Remove last table
router.delete('/last', async (req, res) => {
    try {
        const lastTable = await Table.findOne().sort({ number: -1 });
        if (lastTable) {
            await Table.findByIdAndDelete(lastTable._id);
            res.json({ message: 'Table removed' });
        } else {
            res.status(404).json({ message: 'No tables to remove' });
        }
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;
