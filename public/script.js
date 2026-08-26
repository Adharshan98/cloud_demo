/* CloudTask frontend - talks to the Express API with fetch() */

const API = '/api/tasks';
const HEALTH_API = '/api/health';

const form = document.getElementById('task-form');
const titleInput = document.getElementById('title');
const descInput = document.getElementById('description');
const priorityInput = document.getElementById('priority');
const submitBtn = document.getElementById('submit-btn');
const listEl = document.getElementById('task-list');
const filtersEl = document.getElementById('filters');
const messageEl = document.getElementById('message');

const statTotalEl = document.getElementById('stat-total');
const statPendingEl = document.getElementById('stat-pending');
const statCompletedEl = document.getElementById('stat-completed');
const statusApiEl = document.getElementById('status-api');
const statusServerEl = document.getElementById('status-server');

const EMPTY_MESSAGES = {
  all: 'No tasks yet. Add your first task above.',
  pending: 'No pending tasks. Great job!',
  completed: 'No completed tasks yet.'
};

let tasks = [];
let currentFilter = 'all';
let messageTimer;
let submitting = false;

/* ---------- helpers ---------- */

function showMessage(text, type) {
  clearTimeout(messageTimer);
  messageEl.textContent = text;
  messageEl.className = 'message ' + type;
  messageEl.hidden = false;
  messageTimer = setTimeout(() => { messageEl.hidden = true; }, 3500);
}

async function request(url, options) {
  let res;
  try {
    res = await fetch(url, options);
  } catch (e) {
    // Network-level failure: the server is down or unreachable.
    throw new Error('Unable to connect to the backend. Please check that the server is running.');
  }
  let body = null;
  try { body = await res.json(); } catch (e) { /* no JSON body */ }
  if (!res.ok) {
    throw new Error((body && body.error) || 'Request failed (' + res.status + ')');
  }
  return body;
}

function formatDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '-' : d.toLocaleString();
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Old records may predate the priority field, so fall back to medium.
function priorityOf(task) {
  const p = (task.priority || '').toLowerCase();
  return p === 'low' || p === 'high' ? p : 'medium';
}

/* ---------- rendering ---------- */

// Statistics always describe every task, never just the filtered ones.
function renderStats() {
  const completed = tasks.filter((t) => t.status === 'completed').length;
  statTotalEl.textContent = tasks.length;
  statPendingEl.textContent = tasks.length - completed;
  statCompletedEl.textContent = completed;
}

function renderList() {
  const visible = tasks.filter((t) =>
    currentFilter === 'all' ? true : t.status === currentFilter
  );

  if (visible.length === 0) {
    listEl.innerHTML = '<div class="empty">' + EMPTY_MESSAGES[currentFilter] + '</div>';
    return;
  }

  listEl.innerHTML = visible.map((t) => {
    const done = t.status === 'completed';
    const priority = priorityOf(t);
    return `
      <article class="task ${done ? 'completed' : ''} priority-${priority}">
        <div class="task-head">
          <h3 class="task-title">${escapeHtml(t.title)}</h3>
          <span class="badge priority ${priority}">${priority}</span>
        </div>
        ${t.description ? `<p class="task-desc">${escapeHtml(t.description)}</p>` : ''}
        <div class="task-meta">
          <span class="badge ${done ? 'completed' : 'pending'}">${escapeHtml(t.status)}</span>
          <span>Created: ${escapeHtml(formatDate(t.createdAt))}</span>
        </div>
        <div class="task-actions">
          <button class="btn ${done ? 'btn-undo' : 'btn-complete'}"
                  data-action="toggle" data-id="${t.id}">
            ${done ? 'Mark Pending' : 'Complete'}
          </button>
          <button class="btn btn-delete" data-action="delete" data-id="${t.id}">Delete</button>
        </div>
      </article>`;
  }).join('');
}

function render() {
  renderStats();
  renderList();
}

/* ---------- deployment status ---------- */

function setStatus(el, state, text) {
  el.innerHTML = '<span class="dot dot-' + state + '"></span>' + text;
}

// Reflects the real response from GET /api/health.
async function checkHealth() {
  try {
    const health = await request(HEALTH_API);
    const ok = health && health.status === 'ok';
    setStatus(statusApiEl, ok ? 'ok' : 'down',
      ok ? 'Backend API Connected' : 'Backend API Unavailable');
    setStatus(statusServerEl, ok ? 'ok' : 'down',
      'Server Status: ' + (ok ? 'Operational' : 'Unavailable') +
      (ok && health.service ? ' (' + escapeHtml(health.service) + ')' : ''));
  } catch (err) {
    setStatus(statusApiEl, 'down', 'Backend API Unavailable');
    setStatus(statusServerEl, 'down', 'Server Status: Unreachable');
  }
}

/* ---------- API actions ---------- */

async function loadTasks() {
  listEl.innerHTML = '<div class="empty">Loading tasks...</div>';
  try {
    tasks = await request(API);
    render();
  } catch (err) {
    // Keep the stats honest instead of leaving stale numbers on screen.
    tasks = [];
    renderStats();
    listEl.innerHTML = '<div class="empty error-state">' + escapeHtml(err.message) + '</div>';
  }
}

async function addTask(title, description, priority) {
  const created = await request(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, description, priority })
  });
  tasks.push(created);
  render();
  showMessage('Task added successfully.', 'success');
}

async function toggleTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return;
  const status = task.status === 'completed' ? 'pending' : 'completed';

  const updated = await request(API + '/' + id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  Object.assign(task, updated);
  render();
}

async function deleteTask(id) {
  await request(API + '/' + id, { method: 'DELETE' });
  tasks = tasks.filter((t) => t.id !== id);
  render();
  showMessage('Task deleted.', 'success');
}

/* ---------- events ---------- */

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (submitting) return;

  const title = titleInput.value.trim();
  const description = descInput.value.trim();
  const priority = priorityInput.value || 'medium';

  if (!title) {
    showMessage('Task title is required.', 'error');
    titleInput.classList.add('invalid');
    titleInput.focus();
    return;
  }
  titleInput.classList.remove('invalid');

  // Guard against duplicate submissions while the request is in flight.
  submitting = true;
  submitBtn.disabled = true;
  submitBtn.textContent = 'Adding...';
  try {
    await addTask(title, description, priority);
    form.reset();
    priorityInput.value = 'medium';
    titleInput.focus();
  } catch (err) {
    showMessage(err.message, 'error');
  } finally {
    submitting = false;
    submitBtn.disabled = false;
    submitBtn.textContent = 'Add Task';
  }
});

titleInput.addEventListener('input', () => titleInput.classList.remove('invalid'));

listEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const { action, id } = btn.dataset;
  btn.disabled = true;
  try {
    if (action === 'toggle') await toggleTask(id);
    else if (action === 'delete') await deleteTask(id);
  } catch (err) {
    showMessage(err.message, 'error');
    btn.disabled = false;
    loadTasks();
  }
});

filtersEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.filter');
  if (!btn) return;
  currentFilter = btn.dataset.filter;
  filtersEl.querySelectorAll('.filter').forEach((b) => {
    b.classList.remove('active');
    b.setAttribute('aria-pressed', 'false');
  });
  btn.classList.add('active');
  btn.setAttribute('aria-pressed', 'true');
  render();
});

checkHealth();
loadTasks();
