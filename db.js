// db.js - database connection and table setup.
// Uses a connection POOL so many requests can share a few open connections.
const mysql = require('mysql2/promise');

// Railway provides MYSQL_URL when you link the MySQL service.
// Locally, set MYSQL_URL yourself or use the fallback below.
const url =
  process.env.MYSQL_URL ||
  'mysql://root:password@localhost:3306/designflow';

const pool = mysql.createPool({
  uri: url,
  dateStrings: true,     // return DATE columns as 'YYYY-MM-DD' text instead of JS Date objects
  connectionLimit: 5,
  // Railway's MySQL uses caching_sha2_password logins over its private network without TLS.
  // This lets the driver fetch the server's public key to encrypt the password.
  // Acceptable here because MYSQL_URL points to Railway's internal network, not the internet.
  allowPublicKeyRetrieval: true,
});

// Each table is created only if it does not exist yet, so this is safe to run on every start.
// ON DELETE CASCADE: deleting a user deletes their projects; deleting a project deletes
// everything inside it. This keeps the data consistent (no orphan rows).
const schema = [
  `CREATE TABLE IF NOT EXISTS users (
     id INT AUTO_INCREMENT PRIMARY KEY,
     username VARCHAR(30) NOT NULL UNIQUE,
     email VARCHAR(255) NOT NULL UNIQUE,
     password_hash VARCHAR(255) NOT NULL,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
   )`,
  `CREATE TABLE IF NOT EXISTS projects (
     id INT AUTO_INCREMENT PRIMARY KEY,
     user_id INT NOT NULL,
     name VARCHAR(100) NOT NULL,
     description TEXT,
     deadline DATE NULL,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
   )`,
  `CREATE TABLE IF NOT EXISTS ideas (
     id INT AUTO_INCREMENT PRIMARY KEY,
     project_id INT NOT NULL,
     title VARCHAR(150) NOT NULL,
     notes TEXT,
     category VARCHAR(50) NOT NULL DEFAULT 'General',
     pos_x INT NULL,
     pos_y INT NULL,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
   )`,
  `CREATE TABLE IF NOT EXISTS idea_links (
     id INT AUTO_INCREMENT PRIMARY KEY,
     project_id INT NOT NULL,
     from_idea INT NOT NULL,
     to_idea INT NOT NULL,
     UNIQUE KEY unique_link (from_idea, to_idea),
     FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
     FOREIGN KEY (from_idea) REFERENCES ideas(id) ON DELETE CASCADE,
     FOREIGN KEY (to_idea) REFERENCES ideas(id) ON DELETE CASCADE
   )`,
  `CREATE TABLE IF NOT EXISTS tasks (
     id INT AUTO_INCREMENT PRIMARY KEY,
     project_id INT NOT NULL,
     idea_id INT NULL,
     title VARCHAR(150) NOT NULL,
     status ENUM('todo', 'in_progress', 'done') NOT NULL DEFAULT 'todo',
     due_date DATE NULL,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
     FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE SET NULL
   )`,
  `CREATE TABLE IF NOT EXISTS files (
     id INT AUTO_INCREMENT PRIMARY KEY,
     project_id INT NOT NULL,
     file_name VARCHAR(255) NOT NULL,
     file_type VARCHAR(50),
     location VARCHAR(500),
     notes TEXT,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
   )`,
];

async function initDb() {
  // Order matters: a table must exist before another table can reference it.
  for (const sql of schema) {
    await pool.query(sql);
  }
}

module.exports = { pool, initDb };
