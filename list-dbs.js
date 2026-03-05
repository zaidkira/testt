require('dotenv').config();
const { MongoClient } = require('mongodb');

async function listAllDBs() {
    const client = new MongoClient(process.env.MONGODB_URI);
    try {
        await client.connect();
        const admin = client.db().admin();
        const dbs = await admin.listDatabases();
        console.log('--- Databases ---');
        dbs.databases.forEach(db => console.log(db.name));
        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}
listAllDBs();
