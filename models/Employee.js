const mongoose = require('mongoose');

// سجل الحضور اليومي
const AttendanceSchema = new mongoose.Schema({
    date: { type: Date, required: true },
    present: { type: Boolean, default: true }, // تلقائياً حاضر
    paid: { type: Boolean, default: false },
    note: { type: String, default: '' } // ملاحظات (غياب، إجازة، إلخ)
});

// سجل السلف (المبالغ المأخوذة قبل الراتب)
const AdvanceSchema = new mongoose.Schema({
    date: { type: Date, default: Date.now },
    amount: { type: Number, required: true }, // المبلغ (سالب)
    note: { type: String, default: '' },
    weekStart: { type: Date } // بداية الأسبوع
});

const EmployeeSchema = new mongoose.Schema({
    name: { type: String, required: true },
    dailyWage: { type: Number, required: true }, // الأجر اليومي
    attendance: [AttendanceSchema], // سجل الحضور
    advances: [AdvanceSchema], // سجل السلف
    initialBalance: { type: Number, default: 0 }, // الذمة الأولية
    createdAt: { type: Date, default: Date.now }
});

// دالة لحساب الراتب الأسبوعي
EmployeeSchema.methods.calculateWeeklySalary = function (weekStart, weekEnd) {
    const daysWorked = this.attendance.filter(a =>
        a.present &&
        a.date >= weekStart &&
        a.date <= weekEnd
    ).length;

    const totalAdvances = this.advances
        .filter(adv => adv.date >= weekStart && adv.date <= weekEnd)
        .reduce((sum, adv) => sum + adv.amount, 0);

    const grossSalary = daysWorked * this.dailyWage;
    const netSalary = grossSalary - Math.abs(totalAdvances);

    return {
        daysWorked,
        grossSalary,
        totalAdvances: Math.abs(totalAdvances),
        netSalary,
        weekStart,
        weekEnd
    };
};

module.exports = mongoose.model('Employee', EmployeeSchema);
