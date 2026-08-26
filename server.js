/**
 * CloudTask - Student Task Manager
 * Express REST API + static frontend, tasks persisted in data/tasks.json
 */

const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'tasks.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

/* ---------- task helpers ---------- */

const PRIORITIES = ['low', 'medium', 'high'];
const DEFAULT_PRIORITY = 'medium';

// Accepts anything and returns a valid priority, so old records
// saved before this field existed still work.
function normalizePriority(value) {
  if (typeof value !== 'string') return DEFAULT_PRIORITY;
  const clean = value.trim().toLowerCase();
  return PRIORITIES.includes(clean) ? clean : DEFAULT_PRIORITY;
}

// Migrates a stored record to the current task shape on read.
function normalizeTask(task) {
  return Object.assign({}, task, {
    priority: normalizePriority(task && task.priority),
    status: task && task.status === 'completed' ? 'completed' : 'pending'
  });
}

/* ---------- storage helpers ---------- */

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '[]', 'utf8');
}

function readTasks() {
  ensureStore();
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed.map(normalizeTask) : [];
  } catch (err) {
    console.error('Could not parse tasks.json, starting with an empty list:', err.message);
    return [];
  }
}

function writeTasks(tasks) {
  ensureStore();
  fs.writeFileSync(DATA_FILE, JSON.stringify(tasks, null, 2), 'utf8');
}

/* ---------- API routes ---------- */

// GET /api/health -> used by the frontend to show the deployment status
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'CloudTask API',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// GET /api/tasks -> all tasks
app.get('/api/tasks', (req, res) => {
  try {
    res.json(readTasks());
  } catch (err) {
    res.status(500).json({ error: 'Failed to read tasks' });
  }
});

// POST /api/tasks -> create a task
app.post('/api/tasks', (req, res) => {
  const { title, description, priority } = req.body || {};

  if (typeof title !== 'string' || title.trim() === '') {
    return res.status(400).json({ error: 'Task title is required' });
  }

  const task = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    title: title.trim(),
    description: typeof description === 'string' ? description.trim() : '',
    priority: normalizePriority(priority),
    status: 'pending',
    createdAt: new Date().toISOString()
  };

  try {
    const tasks = readTasks();
    tasks.push(task);
    writeTasks(tasks);
    res.status(201).json(task);
  } catch (err) {
    res.status(500).json({ error: 'Failed to save task' });
  }
});

// PUT /api/tasks/:id -> update status (defaults to marking completed)
app.put('/api/tasks/:id', (req, res) => {
  const { status, priority } = req.body || {};
  const newStatus = status === undefined ? 'completed' : status;

  if (newStatus !== 'pending' && newStatus !== 'completed') {
    return res.status(400).json({ error: "status must be 'pending' or 'completed'" });
  }

  if (priority !== undefined && !PRIORITIES.includes(String(priority).toLowerCase())) {
    return res.status(400).json({ error: "priority must be 'low', 'medium' or 'high'" });
  }

  try {
    const tasks = readTasks();
    const task = tasks.find((t) => t.id === req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    task.status = newStatus;
    if (priority !== undefined) task.priority = normalizePriority(priority);
    writeTasks(tasks);
    res.json(task);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// DELETE /api/tasks/:id
app.delete('/api/tasks/:id', (req, res) => {
  try {
    const tasks = readTasks();
    const index = tasks.findIndex((t) => t.id === req.params.id);
    if (index === -1) return res.status(404).json({ error: 'Task not found' });

    const [removed] = tasks.splice(index, 1);
    writeTasks(tasks);
    res.json({ message: 'Task deleted', task: removed });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

// Unknown API route
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

app.listen(PORT, () => {
  ensureStore();
  console.log(`CloudTask server running on http://localhost:${PORT}`);
});
