/**
 * CloudTask - Student Task Manager
 * Express REST API + static frontend, tasks persisted in a SQLite
 * database file on the EC2 instance (data/cloudtask.db).
 */

const express = require('express');
const path = require('path');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PRIORITIES = db.PRIORITIES;

/* ---------- API routes ---------- */

// GET /api/health -> used by the frontend to show the deployment status
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'CloudTask API',
    database: 'sqlite',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// GET /api/tasks -> all tasks
app.get('/api/tasks', (req, res) => {
  try {
    res.json(db.listTasks());
  } catch (err) {
    console.error('GET /api/tasks failed:', err.message);
    res.status(500).json({ error: 'Failed to read tasks' });
  }
});

// POST /api/tasks -> create a task
app.post('/api/tasks', (req, res) => {
  const { title, description, priority } = req.body || {};

  if (typeof title !== 'string' || title.trim() === '') {
    return res.status(400).json({ error: 'Task title is required' });
  }

  try {
    const task = db.createTask({ title, description, priority });
    res.status(201).json(task);
  } catch (err) {
    console.error('POST /api/tasks failed:', err.message);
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
    const task = db.updateTask(req.params.id, { status: newStatus, priority });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json(task);
  } catch (err) {
    console.error('PUT /api/tasks failed:', err.message);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// DELETE /api/tasks/:id
app.delete('/api/tasks/:id', (req, res) => {
  try {
    const removed = db.deleteTask(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Task not found' });
    res.json({ message: 'Task deleted', task: removed });
  } catch (err) {
    console.error('DELETE /api/tasks failed:', err.message);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

// Unknown API route
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Create the schema (and import any old JSON tasks) before accepting traffic.
db.init();

app.listen(PORT, () => {
  console.log(`CloudTask server running on http://localhost:${PORT}`);
});
