const Database = require('better-sqlite3');
const dbPath = process.argv[2] || '/root/Sputnik/sputnik_data.db';
const db = new Database(dbPath);
const rows = db.prepare('SELECT key FROM sync_data').all();
console.log('Keys in sync_data:', rows.map(r => r.key).join(', '));
const s = db.prepare('SELECT value FROM sync_data WHERE key=?').get('spheres');
if (s) console.log('Spheres (first 300 chars):', s.value.substring(0, 300));
db.close();
