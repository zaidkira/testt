// Simple test to check Google Sheets connection
require('dotenv').config();
const { GoogleSpreadsheet } = require('google-spreadsheet');
const { JWT } = require('google-auth-library');

async function testGoogleSheets() {
    try {
        console.log('Testing Google Sheets Connection...');
        console.log('Sheet ID:', process.env.GOOGLE_SHEET_ID);
        console.log('Service Account:', process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);

        const serviceAccountAuth = new JWT({
            email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
            key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
            scopes: ['https://www.googleapis.com/auth/spreadsheets'],
        });

        const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, serviceAccountAuth);

        console.log('Loading document info...');
        await doc.loadInfo();

        console.log('✅ Successfully connected to Google Sheets!');
        console.log('Title:', doc.title);
        console.log('Sheets:', doc.sheetCount);

        // List all sheets
        doc.sheetsByIndex.forEach((sheet, index) => {
            console.log(`  Sheet ${index}: ${sheet.title} (${sheet.rowCount} rows)`);
        });

    } catch (error) {
        console.error('❌ Error connecting to Google Sheets:');
        console.error('Error message:', error.message);
        if (error.response) {
            console.error('Response status:', error.response.status);
            console.error('Response data:', error.response.data);
        }
    }
}

testGoogleSheets();
