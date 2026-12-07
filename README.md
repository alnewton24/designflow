# DesignFlow

Idea organization and project planning for graphic designers.
Node.js + Express 5 + EJS + MySQL, deployed on Railway.

## Features
- Accounts: register, log in, log out (bcrypt-hashed passwords, sessions)
- Projects: create, edit, delete, deadline, progress bar
- Ideas: add, edit, delete, grouped by category
- Mind map: drag ideas into place, connect related ideas, remove connections (saved automatically)
- Tasks: turn ideas into steps, set due dates, mark To do / In progress / Done
- Files: record file names, types and locations or links (the files stay where they are)
- Backup: download a whole project as a JSON file

## Project structure
```
server.js          app setup: middleware, sessions, routes, error pages
db.js              MySQL connection pool + creates tables on startup
helpers.js         validation, login check, project ownership check
routes/auth.js     register / login / logout
routes/projects.js dashboard, projects, ideas, tasks, files, export
routes/api.js      JSON endpoints for the mind map
views/*.ejs        HTML templates
public/style.css   styles
public/mindmap.js  mind map drawing and dragging (runs in the browser)
```

## Run it on your computer
1. Install Node.js 18+ and MySQL.
2. Create the database (tables are created automatically on first start):
   ```sql
   CREATE DATABASE designflow;
   ```
3. Install packages and start:
   ```bash
   npm install
   MYSQL_URL="mysql://root:YOURPASSWORD@localhost:3306/designflow" npm run dev
   ```
   On Windows PowerShell:
   ```powershell
   $env:MYSQL_URL="mysql://root:YOURPASSWORD@localhost:3306/designflow"; npm run dev
   ```
4. Open http://localhost:3000

No local MySQL? Use Railway's database from your computer instead: in Railway, open
the MySQL service → Variables → copy `MYSQL_PUBLIC_URL`, and use that as `MYSQL_URL` above.

## Deploy on Railway
1. Push this folder to a GitHub repository.
2. In Railway: **New Project → Deploy from GitHub repo** → pick the repo.
3. In the same project: **+ New → Database → MySQL**.
4. Open the web service → **Variables** and add:
   - `MYSQL_URL` = `${{MySQL.MYSQL_URL}}` (reference to the database service)
   - `SESSION_SECRET` = a long random string
   - `NODE_ENV` = `production`
5. Web service → **Settings → Networking → Generate Domain**. That is your link.
6. Railway runs `npm install` and `npm start` automatically and sets `PORT`.

Note: on Railway's free plan the app sleeps when idle; the first visit after a pause is slower.
Open the link a few minutes before presenting.
