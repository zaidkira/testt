const mongoose = require('mongoose');

const AttendanceSchema = new mongoose.Schema({
    date: { type: Date, required: true },
    present: { type: Boolean, default: false },
    paid: { type: Boolean, default: false },
});

const EmployeeSchema = new mongoose.Schema({
    name: { type: String, required: true },
    dailyWage: { type: Number, required: true },
    attendance: [AttendanceSchema],
});

module.exports = mongoose.model('Employee', EmployeeSchema);
