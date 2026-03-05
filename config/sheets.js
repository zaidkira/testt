const { GoogleSpreadsheet } = require('google-spreadsheet');
const { JWT } = require('google-auth-library');

// Initialize Google Sheets Auth
function getAuth() {
    return new JWT({
        email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
        key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
}

function handleSheetError(err, context) {
    if (err.response && err.response.status === 403) {
        console.warn(`\n⚠️ [Google Sheets] PERMISSION DENIED (${context})`);
        console.warn(`   Please share the Google Sheet (${process.env.GOOGLE_SHEET_ID}) with the following email:`);
        console.warn(`   👉 ${process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL}\n`);
    } else {
        console.error(`❌ [Google Sheets] Error in ${context}: ${err.message}`);
    }
}

// Get or create a sheet by title
async function getOrCreateSheet(doc, title, headers) {

    let sheet = doc.sheetsByTitle[title];

    if (!sheet) {
        sheet = await doc.addSheet({ title, headerValues: headers });
        console.log(`Created new sheet: ${title}`);
    }

    return sheet;
}

// Sync Order to Google Sheets
async function syncOrderToSheet(order) {
    try {
        const serviceAccountAuth = getAuth();
        const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, serviceAccountAuth);
        await doc.loadInfo();

        const sheet = await getOrCreateSheet(doc, 'Payments (المدفوعات)', [
            'Order ID', 'Date', 'Type', 'Table', 'Serveur', 'Cashier', 'Total', 'Payment Method', 'Notes'
        ]);

        await sheet.addRow({
            'Order ID': order._id.toString(),
            'Date': new Date(order.timestamp).toLocaleString('ar-MA'),
            'Type': order.type || 'dine-in',
            'Table': order.tableId || 'N/A',
            'Serveur': order.serveurName || 'N/A',
            'Cashier': order.caissierName || 'N/A',
            'Total': order.total,
            'Payment Method': order.paymentMethod || 'cash',
            'Notes': order.notes || ''
        });
        console.log('Order synced to Google Sheets');
    } catch (err) {
        handleSheetError(err, 'syncOrderToSheet');
    }
}

// Sync Menu Item to Google Sheets
async function syncMenuItemToSheet(menuItem) {
    try {
        const serviceAccountAuth = getAuth();
        const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, serviceAccountAuth);
        await doc.loadInfo();

        const sheet = await getOrCreateSheet(doc, 'Menu Items', [
            'Item ID', 'Name', 'Type', 'Price', 'Ingredients'
        ]);

        await sheet.addRow({
            'Item ID': menuItem._id.toString(),
            'Name': menuItem.name,
            'Type': menuItem.type,
            'Price': menuItem.price,
            'Ingredients': menuItem.ingredients ? menuItem.ingredients.join(', ') : ''
        });
        console.log('Menu item synced to Google Sheets');
    } catch (error) {
        handleSheetError(error, 'syncMenuItemToSheet');
    }
}

// Sync User to Google Sheets
async function syncUserToSheet(user) {
    try {
        const serviceAccountAuth = getAuth();
        const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, serviceAccountAuth);
        await doc.loadInfo();

        const sheet = await getOrCreateSheet(doc, 'Users', [
            'User ID', 'Username', 'Name', 'Role', 'Phone', 'Address'
        ]);

        await sheet.addRow({
            'User ID': user._id.toString(),
            'Username': user.username,
            'Name': user.name,
            'Role': user.role,
            'Phone': user.phone || '',
            'Address': user.address || ''
        });
        console.log('User synced to Google Sheets');
    } catch (error) {
        handleSheetError(error, 'syncUserToSheet');
    }
}

// Sync Stock Item to Google Sheets
async function syncStockToSheet(item) {
    try {
        const serviceAccountAuth = getAuth();
        const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, serviceAccountAuth);
        await doc.loadInfo();

        const sheet = await getOrCreateSheet(doc, 'Stock', [
            'ID', 'Name', 'Quantity', 'Unit', 'Min Quantity'
        ]);

        await sheet.addRow({
            'ID': item._id.toString(),
            'Name': item.name,
            'Quantity': item.quantity,
            'Unit': item.unit,
            'Min Quantity': item.minQuantity
        });
        console.log('Stock synced to Google Sheets');
    } catch (error) {
        handleSheetError(error, 'syncStockToSheet');
    }
}

// Sync Supplier to Google Sheets
async function syncSupplierToSheet(supplier) {
    try {
        const serviceAccountAuth = getAuth();
        const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, serviceAccountAuth);
        await doc.loadInfo();

        const sheet = await getOrCreateSheet(doc, 'Suppliers', [
            'ID', 'Name', 'Type', 'Amount', 'Status'
        ]);

        await sheet.addRow({
            'ID': supplier._id.toString(),
            'Name': supplier.name,
            'Type': supplier.type || '',
            'Amount': supplier.amount || 0,
            'Status': supplier.isPaid ? 'Paid' : 'Unpaid'
        });
        console.log('Supplier synced to Google Sheets');
    } catch (error) {
        handleSheetError(error, 'syncSupplierToSheet');
    }
}

// Sync Expense to Google Sheets
async function syncExpenseToSheet(expense) {
    try {
        const serviceAccountAuth = getAuth();
        const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, serviceAccountAuth);
        await doc.loadInfo();

        const sheet = await getOrCreateSheet(doc, 'Expenses', [
            'Date', 'Type', 'Amount', 'Recipient', 'Description'
        ]);

        await sheet.addRow({
            'Date': expense.timestamp.toLocaleString(),
            'Type': expense.type,
            'Amount': expense.amount,
            'Recipient': expense.recipientName || '',
            'Description': expense.description || ''
        });
        console.log('Expense synced to Google Sheets');
    } catch (error) {
        handleSheetError(error, 'syncExpenseToSheet');
    }
}

// Sync Review to Google Sheets
async function syncReviewToSheet(review) {
    try {
        const serviceAccountAuth = getAuth();
        const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, serviceAccountAuth);
        await doc.loadInfo();

        const sheet = await getOrCreateSheet(doc, 'Reviews (التقييمات)', [
            'ID', 'Date', 'Name', 'Rating', 'Text'
        ]);

        await sheet.addRow({
            'ID': review._id.toString(),
            'Date': review.timestamp.toLocaleString(),
            'Name': review.name,
            'Rating': review.rating,
            'Text': review.text
        });
        console.log('Review synced to Google Sheets');
    } catch (error) {
        handleSheetError(error, 'syncReviewToSheet');
    }
}

// Get Reviews from Google Sheets
async function getReviewsFromSheet() {
    try {
        const serviceAccountAuth = getAuth();
        const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, serviceAccountAuth);
        await doc.loadInfo();

        const sheet = doc.sheetsByTitle['Reviews (التقييمات)'];
        if (!sheet) return [];

        const rows = await sheet.getRows();
        return rows.map(row => ({
            id: row.get('ID'),
            timestamp: new Date(row.get('Date')),
            name: row.get('Name'),
            rating: parseInt(row.get('Rating')),
            text: row.get('Text')
        }));
    } catch (error) {
        handleSheetError(error, 'getReviewsFromSheet');
        return [];
    }
}

// Sync Daily Summary to Google Sheets
async function syncDailyStatsToSheet(stats) {
    try {
        const serviceAccountAuth = getAuth();
        const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, serviceAccountAuth);
        await doc.loadInfo();

        const sheet = await getOrCreateSheet(doc, 'Daily Reports (التقارير اليومية)', [
            'Date', 'Total Revenue', 'Today Revenue', 'Orders Count'
        ]);

        // If running at 3 AM, the date should be "Yesterday"
        const reportDate = new Date();
        if (reportDate.getHours() < 6) {
            reportDate.setDate(reportDate.getDate() - 1);
        }

        await sheet.addRow({
            'Date': reportDate.toLocaleDateString('ar-DZ'),
            'Total Revenue': stats.totalRevenue || 0,
            'Today Revenue': stats.todayRevenue || 0,
            'Orders Count': stats.todayCount || stats.totalOrdersCount || 0
        });
        console.log('Daily stats synced to Google Sheets for date:', reportDate.toLocaleDateString('ar-DZ'));
    } catch (error) {
        handleSheetError(error, 'syncDailyStatsToSheet');
    }
}

module.exports = {
    syncOrderToSheet,
    syncMenuItemToSheet,
    syncUserToSheet,
    syncStockToSheet,
    syncSupplierToSheet,
    syncExpenseToSheet,
    syncReviewToSheet,
    syncDailyStatsToSheet,
    getReviewsFromSheet
};
