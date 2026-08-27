# CloudTask – Student Task Manager

A simple full-stack task manager built for a **Cloud Computing Digital Assignment (DA1)**.
The purpose of the project is to demonstrate deploying and hosting a full-stack web
application on an **AWS EC2 instance** running Ubuntu, with **Nginx** as a reverse proxy
and **PM2** keeping the Node.js process alive.

* **Frontend:** HTML5, CSS3, Vanilla JavaScript (no frameworks)
* **Backend:** Node.js + Express.js REST API
* **Database:** SQLite (`data/cloudtask.db`) via `better-sqlite3`, running on the EC2 instance itself
* **Deployment:** Ubuntu on AWS EC2 + Nginx + PM2

---

## 1. Architecture

```
Internet
   │
   │ HTTP :80
   ▼
Nginx  (reverse proxy on the EC2 instance)
   │
   │ localhost:3000
   ▼
Node.js + Express
   │
   ▼
SQLite  (data/cloudtask.db on the EC2 EBS volume)
```

Request flow inside the app:

```
Frontend (public/script.js)
   ↓ fetch()
Express REST API (server.js)
   ↓ db.js
SQLite (data/cloudtask.db)
   ↓ JSON response
Frontend updates the UI
```

No task data is hardcoded in the frontend — everything is fetched from the API.

---

## 2. Project Structure

```
cloudtask/
│
├── server.js                # Express server + REST API
├── package.json             # Dependencies and npm start script
├── README.md                # This file
├── .gitignore
├── nginx-cloudtask.conf     # Example Nginx reverse proxy config
│
├── db.js                    # SQLite schema + queries
│
├── data/
│   └── cloudtask.db         # SQLite database (auto-created, git-ignored)
│
└── public/
    ├── index.html           # UI
    ├── style.css            # Styling
    └── script.js            # fetch() calls to the backend
```

---

## 3. Features

* View all tasks
* Add a task (title + description + priority)
* Mark a task as completed (and back to pending)
* Delete a task
* Filter by **All / Pending / Completed**
* Statistics dashboard (Total / Pending / Completed), always counting every task
  regardless of the active filter
* **Cloud Deployment Status** panel driven by a live `GET /api/health` call, so the
  frontend -> backend connection is visible during the demo

Each task record:

```json
{
  "id": "mt9zpto346sjya",
  "title": "Complete Cloud Computing DA",
  "description": "Deploy the application on AWS EC2",
  "priority": "medium",
  "status": "pending",
  "createdAt": "2026-08-26T11:08:04.851Z"
}
```

`priority` is `"low"`, `"medium"` or `"high"` (default `"medium"`). Anything missing or
unrecognised is stored as `"medium"`, so no manual data fixing is ever needed.

---

## 4. Local Setup

Requirements: Node.js 18 or newer.

```bash
cd cloudtask
npm install
npm start
```

Then open:

```
http://localhost:3000
```

The server creates `data/` and the SQLite database `data/cloudtask.db` automatically on
first run, and the tasks persist after the server is restarted. See section 10 for details.

To run on a different port:

```bash
PORT=4000 npm start
```

---

## 5. API Documentation

Base URL: `http://localhost:3000/api` (or `http://<EC2-PUBLIC-IP>/api` once deployed).

| Method | Endpoint         | Description                | Success | Errors |
|--------|------------------|----------------------------|---------|--------|
| GET    | `/api/health`    | Backend health check       | 200     | - |
| GET    | `/api/tasks`     | Return all tasks           | 200     | 500 |
| POST   | `/api/tasks`     | Create a new task          | 201     | 400 (empty title), 500 |
| PUT    | `/api/tasks/:id` | Update status / priority   | 200     | 400 (bad status or priority), 404 (no such task) |
| DELETE | `/api/tasks/:id` | Delete a task              | 200     | 404 (no such task) |

### GET /api/health

```bash
curl http://localhost:3000/api/health
```

Response `200`:

```json
{
  "status": "ok",
  "service": "CloudTask API",
  "database": "sqlite",
  "uptime": 42,
  "timestamp": "2026-08-26T11:24:34.952Z"
}
```

The frontend calls this on load. If it succeeds the status panel shows
**Backend API Connected**; if the request fails it shows **Backend API Unavailable**.

### GET /api/tasks

```bash
curl http://localhost:3000/api/tasks
```

Returns an array of task objects (`[]` when empty).

### POST /api/tasks

```bash
curl -X POST http://localhost:3000/api/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"Complete Cloud Computing DA","description":"Deploy the application on AWS EC2","priority":"high"}'
```

Response `201`:

```json
{
  "id": "mt9zpto346sjya",
  "title": "Complete Cloud Computing DA",
  "description": "Deploy the application on AWS EC2",
  "priority": "high",
  "status": "pending",
  "createdAt": "2026-08-26T11:08:04.851Z"
}
```

An empty or missing title returns `400 {"error":"Task title is required"}`.
`priority` is optional; anything missing or unrecognised is stored as `"medium"`.
Title and description are trimmed before saving.

### PUT /api/tasks/:id

```bash
curl -X PUT http://localhost:3000/api/tasks/<id> \
  -H "Content-Type: application/json" \
  -d '{"status":"completed"}'
```

`status` must be `"pending"` or `"completed"`. If the body is omitted the task is marked
completed. An optional `priority` (`"low"`/`"medium"`/`"high"`) may be sent in the same
request. An unknown id returns `404 {"error":"Task not found"}`.

### DELETE /api/tasks/:id

```bash
curl -X DELETE http://localhost:3000/api/tasks/<id>
```

Response `200 {"message":"Task deleted","task":{...}}`; unknown id returns `404`.

---

## 6. Local Testing Commands

With the server running (`npm start`) in another terminal:

```bash
# 0. Health check (also powers the Cloud Deployment Status panel)
curl http://localhost:3000/api/health

# 1. List tasks
curl http://localhost:3000/api/tasks

# 2. Create a task (priority is optional, defaults to "medium")
curl -X POST http://localhost:3000/api/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"Test task","description":"Testing the API","priority":"high"}'

# 3. Validation: empty title should return 400
curl -i -X POST http://localhost:3000/api/tasks \
  -H "Content-Type: application/json" -d '{"title":"  "}'

# 4. Mark completed (use the id returned in step 2)
curl -X PUT http://localhost:3000/api/tasks/<id> \
  -H "Content-Type: application/json" -d '{"status":"completed"}'

# 5. Invalid id should return 404
curl -i -X PUT http://localhost:3000/api/tasks/doesnotexist \
  -H "Content-Type: application/json" -d '{}'

# 6. Delete
curl -X DELETE http://localhost:3000/api/tasks/<id>

# 7. Persistence: stop the server (Ctrl+C), run `npm start` again,
#    then GET /api/tasks - previously created tasks are still there.
```

---

## 7. AWS EC2 Deployment

### Step 1 — Create an Ubuntu EC2 instance

1. Sign in to the **AWS Management Console** → **EC2** → **Launch instance**.
2. Name: `cloudtask-server`.
3. AMI: **Ubuntu Server 22.04 LTS (or 24.04 LTS)**, 64-bit x86.
4. Instance type: **t2.micro** / **t3.micro** (Free Tier eligible).
5. Key pair: create a new key pair (e.g. `cloudtask-key`) and download the `.pem` file.
   Keep it private — never commit it to the repository.
6. Storage: default **8 GB gp3 EBS volume** (this holds the app and the SQLite database).
7. Launch the instance and note its **Public IPv4 address**.

### Step 2 — Configure the Security Group

Edit the instance's security group inbound rules:

| Type | Protocol | Port | Source | Why |
|------|----------|------|--------|-----|
| SSH  | TCP | 22 | My IP | So you can log into the server to deploy and manage it |
| HTTP | TCP | 80 | 0.0.0.0/0 | So anyone can reach the site through Nginx |

Port 3000 is **not** opened publicly — Nginx on port 80 proxies to it over `localhost`,
which keeps the Node.js process off the public internet.

### Step 3 — Connect through SSH

```bash
chmod 400 cloudtask-key.pem
ssh -i cloudtask-key.pem ubuntu@<EC2-PUBLIC-IP>
```

### Step 4 — Update Ubuntu

```bash
sudo apt update && sudo apt upgrade -y
```

### Step 5 — Install Node.js and npm

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

(The NodeSource package installs `npm` together with Node.js.)

### Step 6 — Transfer or clone the project

**Option A — clone from GitHub:**

```bash
sudo apt install -y git
cd ~
git clone https://github.com/<your-username>/cloudtask.git
cd cloudtask
```

**Option B — copy from your local machine with `scp`:**

```bash
# run this on your LOCAL machine, from the folder containing cloudtask/
scp -i cloudtask-key.pem -r cloudtask ubuntu@<EC2-PUBLIC-IP>:~/
```

### Step 7 — Install dependencies

```bash
cd ~/cloudtask
npm install
```

### Step 8 — Start the application

```bash
npm start
```

Verify it works locally on the instance:

```bash
curl http://localhost:3000/api/tasks
```

Stop it with `Ctrl+C` — PM2 will run it properly in Step 10.

### Step 9 — Install and configure Nginx

```bash
sudo apt install -y nginx
```

Create the site configuration:

```bash
sudo nano /etc/nginx/sites-available/cloudtask
```

Paste (this is also in `nginx-cloudtask.conf`):

```nginx
server {
    listen 80;
    server_name _;

    location / {
        proxy_pass         http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable the site, remove the default one, test and reload:

```bash
sudo ln -s /etc/nginx/sites-available/cloudtask /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
sudo systemctl enable nginx
```

### Step 10 — Keep the app running with PM2

```bash
sudo npm install -g pm2
cd ~/cloudtask
pm2 start server.js --name cloudtask
pm2 save
pm2 startup systemd -u ubuntu --hp /home/ubuntu
```

What each command does:

| Command | Purpose |
|---------|---------|
| `npm install -g pm2` | Installs the PM2 process manager globally |
| `pm2 start server.js --name cloudtask` | Runs the server as a background process named `cloudtask`, so it keeps running after you close the SSH session, and restarts it if it crashes |
| `pm2 save` | Saves the current process list so it can be restored later |
| `pm2 startup` | Generates/installs a systemd service so PM2 (and the saved apps) start automatically when the EC2 instance reboots |

Useful PM2 commands:

```bash
pm2 list                 # show running processes
pm2 logs cloudtask       # tail application logs
pm2 restart cloudtask    # restart after code changes
pm2 stop cloudtask       # stop the app
pm2 delete cloudtask     # remove it from PM2
```

### Step 11 — Access the application

Open in a browser:

```
http://<EC2-PUBLIC-IP>
```

(Use `http://`, not `https://` — no TLS certificate is configured.)

---

## 8. How This Project Satisfies Cloud Computing DA1

### 1. EC2 Instance Creation and SSH

An Ubuntu Server EC2 instance is launched from the AWS console with a key pair, and all
administration — updating packages, installing Node.js and Nginx, deploying the code — is
done over an **SSH** connection using the `.pem` private key
(`ssh -i cloudtask-key.pem ubuntu@<EC2-PUBLIC-IP>`). This demonstrates provisioning a
cloud virtual machine and securely accessing it remotely.

### 2. Application Deployment / Hosting

A complete full-stack application is hosted on the instance: the **Express backend**
serves the REST API on port 3000, and the same server serves the **HTML/CSS/JS frontend**
from the `public/` directory. **Nginx** runs on port 80 as a reverse proxy in front of it,
and **PM2** keeps the Node.js process running as a background service that survives SSH
logout and instance reboots. This shows a real deployment topology, not just a local dev
server.

### 3. Policy / Access Rights

**AWS IAM** is used to create a separate end-user with restricted permissions instead of
sharing the root account. For example, a user can be granted a read-only policy such as
`AmazonEC2ReadOnlyAccess` so they can view the instance but cannot terminate it or launch
new resources. This demonstrates the principle of least privilege and the difference
between the account owner and a restricted end user.

### 4. Security

**AWS Security Groups** act as a virtual firewall for the instance, and only the required
ports are opened:

* **Port 22 (SSH)** — required so the administrator can connect to the instance to deploy
  and manage the application. It is restricted to a single trusted IP ("My IP") so the
  server is not exposed to SSH brute-force attempts from the whole internet.
* **Port 80 (HTTP)** — required so end users' browsers can reach the web application
  through Nginx. It is open to `0.0.0.0/0` because the app is meant to be publicly
  viewable.

Every other port, including **3000** where Node.js listens, stays closed to the internet.
Traffic reaches Node.js only through Nginx over `localhost`, so the application server
cannot be contacted directly. The project also contains no credentials: no API keys,
passwords, AWS keys or `.pem` files, and `.gitignore` excludes `*.pem` and `.env`.

### 5. Storage

The instance's **EBS (Elastic Block Store)** volume provides persistent block storage for
the operating system, the application source code, `node_modules`, and the **SQLite
database file** `data/cloudtask.db`. Because EBS persists independently of the instance's
memory, tasks survive application restarts and instance reboots. The database is a plain
file on this volume, so the entire stack - frontend, API and database - lives on the one
EC2 instance, with no external database service involved. As part of the DA the EBS volume
can be **expanded** — modify the volume size in the EC2 console, then grow the partition
and filesystem on the instance:

```bash
lsblk                                  # check the device and current size
sudo growpart /dev/xvda 1              # grow the partition
sudo resize2fs /dev/xvda1              # grow the filesystem
df -h                                  # confirm the new size
```

---

## 9. Security Notes

* No authentication is included — this is a demonstration app, by design.
* Never commit your `.pem` key, AWS access keys, or any credentials. `.gitignore` already
  excludes `*.pem` and `.env`.
* `data/cloudtask.db` is git-ignored so each deployment starts with a clean database; the
  server recreates and initialises it automatically on first start.
* All SQL uses **parameterised prepared statements** (`better-sqlite3`), so task text is
  always treated as data and never as SQL - SQL injection through the API is not possible.
* The `tasks` table adds `CHECK` constraints on `priority` and `status`, so invalid values
  cannot be written even if a request bypasses the application-level validation.
* The database file is reachable only by the Unix user running Node.js. SQLite listens on
  no network port at all, so unlike a database server it cannot be reached from the
  internet even if a security group rule were misconfigured.

---

## 10. SQLite Database

Task data is stored in a **SQLite** database that runs as part of the application on the
EC2 instance. SQLite is an embedded database: it is a library inside the Node.js process
writing to a single file, not a separate server process. Nothing outside the instance is
involved, which is what makes the whole application — frontend, API and database —
deployed on EC2.

### Package

| Package | Purpose |
|---------|---------|
| `better-sqlite3` | SQLite driver for Node.js (synchronous API, prepared statements) |

```bash
npm install better-sqlite3
```

### Database location

```
~/cloud_demo/data/cloudtask.db
```

The path can be overridden with the `DB_FILE` environment variable. SQLite also creates
`cloudtask.db-wal` and `cloudtask.db-shm` alongside it because the app enables
**WAL (write-ahead logging)** mode, which handles unclean shutdowns more safely. All three
are git-ignored — the database holds runtime data and never belongs in the repository.

### Schema

Created automatically by [`db.js`](db.js):

```sql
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

CREATE INDEX IF NOT EXISTS idx_tasks_status     ON tasks (status);
CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks (created_at);
```

| Column | Type | Notes |
|--------|------|-------|
| `id` | TEXT | Primary key, base36 string generated by the app |
| `title` | TEXT | Required, trimmed |
| `description` | TEXT | Optional, defaults to `''` |
| `priority` | TEXT | `low` / `medium` / `high`, enforced by `CHECK` |
| `status` | TEXT | `pending` / `completed`, enforced by `CHECK` |
| `created_at` | TEXT | ISO 8601 timestamp |

The column is `created_at`, but the API returns it as `createdAt`; `db.js` maps between
the two so the REST contract and the frontend are unchanged from the earlier version.

### How the application initialises it

On every `npm start`, `db.init()` runs **before** the server accepts traffic and:

1. creates the `data/` directory if missing;
2. opens (or creates) `data/cloudtask.db`;
3. runs `CREATE TABLE IF NOT EXISTS` — safe to repeat on every start;
4. imports any tasks from an older `data/tasks.json`, but **only if the table is empty**,
   then renames the file to `tasks.json.migrated` so the import never runs twice;
5. logs how many tasks the database contains.

No manual migration step or `sqlite3` shell command is needed.

```
SQLite database ready at /home/ubuntu/cloud_demo/data/cloudtask.db (3 task(s)).
CloudTask server running on http://localhost:3000
```

### Updating the deployed instance

```bash
cd ~/cloud_demo
git pull
npm install            # installs better-sqlite3
pm2 restart cloudtask  # or: pm2 restart all
pm2 logs cloudtask --lines 20
```

`better-sqlite3` is a native module and normally installs a prebuilt binary. If `npm
install` instead tries to compile and fails, install the build tools once and retry:

```bash
sudo apt update && sudo apt install -y build-essential python3
npm install better-sqlite3
```

Nginx, the security group, and the PM2 process name are unchanged — only the Node.js
process needs restarting.

### Verifying persistence on EC2

```bash
# 1. Create a task through the public URL
curl -X POST http://<EC2-PUBLIC-IP>/api/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"Persistence test","priority":"high"}'

# 2. Restart Node.js - the database file is untouched by this
pm2 restart cloudtask

# 3. The task is still there
curl http://<EC2-PUBLIC-IP>/api/tasks
```

The data even survives a full instance reboot, because the database file lives on the
EBS volume:

```bash
sudo reboot          # reconnect after ~30s
curl http://<EC2-PUBLIC-IP>/api/tasks
```

### Inspecting the database directly

Useful during the demo to prove a real database is in use.

**Option A - built-in script (no extra install):**

```bash
cd ~/cloud_demo
npm run db:show
```

Prints the database path, the table list, the `tasks` schema, every row, and a
count grouped by status.

**Option B - the sqlite3 command-line shell:**

```bash
sudo apt install -y sqlite3
cd ~/cloud_demo
sqlite3 data/cloudtask.db

sqlite> .tables
sqlite> .schema tasks
sqlite> SELECT id, title, priority, status FROM tasks;
sqlite> SELECT status, COUNT(*) FROM tasks GROUP BY status;
sqlite> .quit
```

**Live demo sequence** - add a task in the browser, then immediately run
`npm run db:show` on the instance and point out the new row. Marking it complete
in the UI and re-running shows `status` flip from `pending` to `completed`.

### Backing it up

Because the database is one file, a backup is a file copy:

```bash
cp data/cloudtask.db ~/cloudtask-backup-$(date +%F).db
```
