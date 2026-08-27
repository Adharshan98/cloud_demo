/**
 * Prints the contents of the SQLite database directly, without going through
 * the API. Useful for demonstrating that task data really is stored in a
 * database on the EC2 instance.
 *
 *   npm run db:show
 */

const path = require('path');
const Database = require('better-sqlite3');

const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'cloudtask.db');

let db;
try {
  db = new Database(DB_FILE, { readonly: true, fileMustExist: true });
} catch (err) {
  console.error('Could not open the database at ' + DB_FILE);
  console.error('Start the application once (npm start) so it gets created.');
  process.exit(1);
}

console.log('Database file : ' + DB_FILE);

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
  .all()
  .map((r) => r.name);
console.log('Tables        : ' + tables.join(', '));

console.log('\n--- Schema of "tasks" ---');
console.log(db.prepare("SELECT sql FROM sqlite_master WHERE name='tasks'").get().sql);

console.log('\n--- All rows in "tasks" ---');
const rows = db.prepare('SELECT id, title, priority, status, created_at FROM tasks').all();
if (rows.length === 0) {
  console.log('(no tasks yet - add one in the web UI, then run this again)');
} else {
  console.table(rows);
}

console.log('--- Task count by status ---');
console.table(db.prepare('SELECT status, COUNT(*) AS count FROM tasks GROUP BY status').all());

db.close();
