# CloudTask – Student Task Manager

A simple full-stack task manager built for a **Cloud Computing Digital Assignment (DA1)**.
The purpose of the project is to demonstrate deploying and hosting a full-stack web
application on an **AWS EC2 instance** running Ubuntu, with **Nginx** as a reverse proxy
and **PM2** keeping the Node.js process alive.

* **Frontend:** HTML5, CSS3, Vanilla JavaScript (no frameworks)
* **Backend:** Node.js + Express.js REST API
* **Storage:** local JSON file (`data/tasks.json`) — no external database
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
data/tasks.json   (on the EC2 EBS volume)
```

Request flow inside the app:

```
Frontend (public/script.js)
   ↓ fetch()
Express REST API (server.js)
   ↓ read/write
data/tasks.json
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
├── data/
│   └── tasks.json           # Task storage (auto-created if missing)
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

`priority` is `"low"`, `"medium"` or `"high"` (default `"medium"`). Tasks saved before
this field existed are read back as `"medium"` automatically - no manual editing of
`tasks.json` is needed.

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

The server creates `data/` and `data/tasks.json` automatically on first run, and the
tasks persist after the server is restarted.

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
6. Storage: default **8 GB gp3 EBS volume** (this holds the app and `tasks.json`).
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
the operating system, the application source code, `node_modules`, and the application
data file `data/tasks.json`. Because EBS persists independently of the instance's memory,
tasks survive application restarts and instance reboots. As part of the DA the EBS volume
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
* `data/tasks.json` is git-ignored so each deployment starts with a clean task list; the
  server recreates it automatically.
