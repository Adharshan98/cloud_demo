/**
 * CloudTask - SQLite storage layer
 *
 * The database is a single file on the EC2 instance (data/cloudtask.db), so the
 * whole application - frontend, API and database - runs on the one EC2 host.
 * The schema is created automatically on startup, and any tasks left over from
 * the older data/tasks.json file are imported once on first run.
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'cloudtask.db');
const LEGACY_JSON = path.join(DATA_DIR, 'tasks.json');

const PRIORITIES = ['low', 'medium', 'high'];
const DEFAULT_PRIORITY = 'medium';

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_FILE);

// WAL keeps reads fast and survives an unclean shutdown better than the
// default journal - worth having when the app runs unattended under PM2.
db.pragma('journal_mode = WAL');

/* ---------- schema ---------- */

// Runs on every start; CREATE TABLE IF NOT EXISTS makes it safe to repeat.
function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id          TEXT PRIMARY KEY,
      title       TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      priority    TEXT NOT NULL DEFAULT 'medium'
                    CHECK (priority IN ('low', 'medium', 'high')),
      status      TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'completed')),
      created_at  TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks (status);
    CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks (created_at);
  `);
}

/* ---------- helpers ---------- */

function normalizePriority(value) {
  if (typeof value !== 'string') return DEFAULT_PRIORITY;
  const clean = value.trim().toLowerCase();
  return PRIORITIES.includes(clean) ? clean : DEFAULT_PRIORITY;
}

function normalizeStatus(value) {
  return value === 'completed' ? 'completed' : 'pending';
}

// The DB column is created_at, but the API has always returned createdAt.
// Mapping here keeps the existing frontend working unchanged.
function rowToTask(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    priority: row.priority,
    status: row.status,
    createdAt: row.created_at
  };
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/* ---------- one-time import of the old JSON store ---------- */

// Only runs when the table is empty, so restarting never duplicates rows.
function importLegacyJson() {
  if (!fs.existsSync(LEGACY_JSON)) return 0;

  const existing = db.prepare('SELECT COUNT(*) AS n FROM tasks').get().n;
  if (existing > 0) return 0;

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(LEGACY_JSON, 'utf8'));
  } catch (err) {
    console.error('Could not parse data/tasks.json, skipping import:', err.message);
    return 0;
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return 0;

  const insert = db.prepare(`
    INSERT OR IGNORE INTO tasks (id, title, description, priority, status, created_at)
    VALUES (@id, @title, @description, @priority, @status, @created_at)
  `);

  const insertMany = db.transaction((rows) => {
    for (const row of rows) insert.run(row);
  });

  const rows = parsed
    .filter((t) => t && typeof t.title === 'string' && t.title.trim() !== '')
    .map((t) => ({
      id: typeof t.id === 'string' && t.id ? t.id : newId(),
      title: String(t.title).trim(),
      description: typeof t.description === 'string' ? t.description.trim() : '',
      priority: normalizePriority(t.priority),
      status: normalizeStatus(t.status),
      created_at: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString()
    }));

  if (rows.length === 0) return 0;
  insertMany(rows);

  // Renamed rather than deleted, so the original data is still recoverable.
  try {
    fs.renameSync(LEGACY_JSON, LEGACY_JSON + '.migrated');
  } catch (err) {
    console.error('Imported tasks but could not rename tasks.json:', err.message);
  }

  return rows.length;
}

/* ---------- queries ---------- */

const stmts = {};

function prepareStatements() {
  stmts.all = db.prepare('SELECT * FROM tasks ORDER BY created_at ASC');
  stmts.byId = db.prepare('SELECT * FROM tasks WHERE id = ?');
  stmts.insert = db.prepare(`
    INSERT INTO tasks (id, title, description, priority, status, created_at)
    VALUES (@id, @title, @description, @priority, @status, @created_at)
  `);
  stmts.updateStatus = db.prepare('UPDATE tasks SET status = ? WHERE id = ?');
  stmts.updateStatusAndPriority =
    db.prepare('UPDATE tasks SET status = ?, priority = ? WHERE id = ?');
  stmts.delete = db.prepare('DELETE FROM tasks WHERE id = ?');
}

function listTasks() {
  return stmts.all.all().map(rowToTask);
}

function getTask(id) {
  return rowToTask(stmts.byId.get(id));
}

function createTask({ title, description, priority }) {
  const row = {
    id: newId(),
    title: String(title).trim(),
    description: typeof description === 'string' ? description.trim() : '',
    priority: normalizePriority(priority),
    status: 'pending',
    created_at: new Date().toISOString()
  };
  stmts.insert.run(row);
  return rowToTask(row);
}

// Returns the updated task, or null when the id does not exist.
function updateTask(id, { status, priority }) {
  if (!stmts.byId.get(id)) return null;

  if (priority === undefined) {
    stmts.updateStatus.run(normalizeStatus(status), id);
  } else {
    stmts.updateStatusAndPriority.run(normalizeStatus(status), normalizePriority(priority), id);
  }
  return getTask(id);
}

// Returns the deleted task, or null when the id does not exist.
function deleteTask(id) {
  const task = getTask(id);
  if (!task) return null;
  stmts.delete.run(id);
  return task;
}

/* ---------- startup ---------- */

function init() {
  initSchema();
  prepareStatements();

  const imported = importLegacyJson();
  if (imported > 0) {
    console.log(`Imported ${imported} task(s) from data/tasks.json into SQLite.`);
  }

  const count = db.prepare('SELECT COUNT(*) AS n FROM tasks').get().n;
  console.log(`SQLite database ready at ${DB_FILE} (${count} task(s)).`);
}

module.exports = {
  init,
  listTasks,
  getTask,
  createTask,
  updateTask,
  deleteTask,
  PRIORITIES,
  DB_FILE
};
