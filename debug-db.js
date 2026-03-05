require('dotenv').config();
const mongoose = require('mongoose');

async function debugDB() {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        const collections = await mongoose.connection.db.listCollections().toArray();
        console.log('--- Collections ---');
        console.log(collections.map(c => c.name));

        const count = await mongoose.connection.db.collection('printers').countDocuments();
        console.log(`Printers count in 'printers' collection: ${count}`);

        const allPrinters = await mongoose.connection.db.collection('printers').find().toArray();
        console.log('Printers content:', JSON.stringify(allPrinters, null, 2));

        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}
debugDB();
