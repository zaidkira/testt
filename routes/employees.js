const express = require('express');
const router = express.Router();
const Employee = require('../models/Employee');
const { syncUserToSheet } = require('../config/sheets');

// الحصول على جميع الموظفين
router.get('/', async (req, res) => {
    try {
        const employees = await Employee.find();
        res.json(employees);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// إضافة موظف جديد
router.post('/', async (req, res) => {
    const employee = new Employee(req.body);
    try {
        const newEmployee = await employee.save();
        syncUserToSheet(newEmployee).catch(err => console.error('Sheet sync failed:', err));
        res.status(201).json(newEmployee);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// تحديث بيانات موظف
router.patch('/:id', async (req, res) => {
    try {
        const employee = await Employee.findByIdAndUpdate(req.params.id, req.body, { new: true });
        syncUserToSheet(employee).catch(err => console.error('Sheet sync failed:', err));
        res.json(employee);
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// حذف موظف
router.delete('/:id', async (req, res) => {
    try {
        await Employee.findByIdAndDelete(req.params.id);
        res.json({ message: 'Employee deleted' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ✅ تسجيل الحضور التلقائي لجميع الموظفين (يُنفذ يومياً)
router.post('/auto-attendance', async (req, res) => {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const employees = await Employee.find();
        let updated = 0;

        for (const emp of employees) {
            // تحقق إذا الحضور مسجل لهذا اليوم
            const hasToday = emp.attendance.some(a => {
                const attDate = new Date(a.date);
                attDate.setHours(0, 0, 0, 0);
                return attDate.getTime() === today.getTime();
            });

            if (!hasToday) {
                emp.attendance.push({
                    date: today,
                    present: true, // حاضر تلقائياً
                    paid: false
                });
                await emp.save();
                updated++;
            }
        }

        res.json({ message: `تم تسجيل الحضور لـ ${updated} موظف`, date: today });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ❌ تسجيل غياب موظف (تحويل الحضور إلى غياب)
router.post('/:id/mark-absent', async (req, res) => {
    try {
        const { date } = req.body; // التاريخ المراد تسجيل الغياب فيه
        const employee = await Employee.findById(req.params.id);

        if (!employee) {
            return res.status(404).json({ message: 'الموظف غير موجود' });
        }

        const targetDate = new Date(date || Date.now());
        targetDate.setHours(0, 0, 0, 0);

        // البحث عن سجل الحضور لهذا اليوم
        const attendanceRecord = employee.attendance.find(a => {
            const attDate = new Date(a.date);
            attDate.setHours(0, 0, 0, 0);
            return attDate.getTime() === targetDate.getTime();
        });

        if (attendanceRecord) {
            attendanceRecord.present = false;
            attendanceRecord.note = req.body.note || 'غياب';
        } else {
            // إنشاء سجل جديد للغياب
            employee.attendance.push({
                date: targetDate,
                present: false,
                paid: false,
                note: req.body.note || 'غياب'
            });
        }

        await employee.save();
        res.json({ message: 'تم تسجيل الغياب', employee });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ✅ إلغاء الغياب (تحويل إلى حضور) أو تسجيل حضور جديد
router.post('/:id/mark-present', async (req, res) => {
    try {
        const { date } = req.body;
        const employee = await Employee.findById(req.params.id);

        if (!employee) {
            return res.status(404).json({ message: 'الموظف غير موجود' });
        }

        const targetDate = new Date(date || Date.now());
        targetDate.setHours(0, 0, 0, 0);

        const attendanceRecord = employee.attendance.find(a => {
            const attDate = new Date(a.date);
            attDate.setHours(0, 0, 0, 0);
            return attDate.getTime() === targetDate.getTime();
        });

        if (attendanceRecord) {
            attendanceRecord.present = true;
            attendanceRecord.note = '';
        } else {
            // إنشاء سجل جديد للحضور
            employee.attendance.push({
                date: targetDate,
                present: true,
                paid: false,
                note: ''
            });
        }

        await employee.save();
        res.json({ message: 'تم تسجيل الحضور', employee });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ✅ نقطة نهاية عامة لتسجيل الحضور/الغياب (لتوافق apiService)
router.post('/:id/attendance', async (req, res) => {
    try {
        const { date, present } = req.body;
        const employee = await Employee.findById(req.params.id);

        if (!employee) {
            return res.status(404).json({ message: 'الموظف غير موجود' });
        }

        const targetDate = new Date(date || Date.now());
        targetDate.setHours(0, 0, 0, 0);

        const attendanceRecord = employee.attendance.find(a => {
            const attDate = new Date(a.date);
            attDate.setHours(0, 0, 0, 0);
            return attDate.getTime() === targetDate.getTime();
        });

        if (attendanceRecord) {
            attendanceRecord.present = present;
            if (present) attendanceRecord.note = '';
        } else {
            employee.attendance.push({
                date: targetDate,
                present: present,
                paid: false,
                note: present ? '' : 'غياب'
            });
        }

        await employee.save();
        res.json({ message: present ? 'تم تسجيل الحضور' : 'تم تسجيل الغياب', employee });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// 💰 تسجيل سلفة (مبلغ مأخوذ قبل الراتب)
router.post('/:id/advance', async (req, res) => {
    try {
        const { amount, note } = req.body;
        const employee = await Employee.findById(req.params.id);

        if (!employee) {
            return res.status(404).json({ message: 'الموظف غير موجود' });
        }

        // حساب بداية الأسبوع الحالي (السبت)
        const now = new Date();
        const dayOfWeek = now.getDay();
        const weekStart = new Date(now);
        weekStart.setDate(now.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1));
        weekStart.setHours(0, 0, 0, 0);

        employee.advances.push({
            date: new Date(),
            amount: -Math.abs(amount), // تخزين كرقم سالب
            note: note || 'سلفة',
            weekStart
        });

        await employee.save();
        res.json({ message: 'تم تسجيل السلفة', employee });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// 📊 حساب الراتب الأسبوعي لموظف
router.get('/:id/weekly-salary', async (req, res) => {
    try {
        const employee = await Employee.findById(req.params.id);

        if (!employee) {
            return res.status(404).json({ message: 'الموظف غير موجود' });
        }

        // حساب بداية ونهاية الأسبوع الحالي
        const now = new Date();
        const dayOfWeek = now.getDay();
        const weekStart = new Date(now);
        weekStart.setDate(now.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1));
        weekStart.setHours(0, 0, 0, 0);

        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekStart.getDate() + 6);
        weekEnd.setHours(23, 59, 59, 999);

        const salary = employee.calculateWeeklySalary(weekStart, weekEnd);

        res.json({
            employee: {
                id: employee._id,
                name: employee.name,
                dailyWage: employee.dailyWage
            },
            ...salary
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// 📊 تقرير أسبوعي لجميع الموظفين
router.get('/weekly-report', async (req, res) => {
    try {
        const employees = await Employee.find();

        const now = new Date();
        const dayOfWeek = now.getDay();
        const weekStart = new Date(now);
        weekStart.setDate(now.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1));
        weekStart.setHours(0, 0, 0, 0);

        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekStart.getDate() + 6);
        weekEnd.setHours(23, 59, 59, 999);

        const report = employees.map(emp => ({
            id: emp._id,
            name: emp.name,
            dailyWage: emp.dailyWage,
            ...emp.calculateWeeklySalary(weekStart, weekEnd)
        }));

        res.json({ weekStart, weekEnd, employees: report });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;
