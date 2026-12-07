// helpers.js - small shared functions for validation, login checks and ownership checks.
const { pool } = require('./db');

// Turn any form value into a trimmed string ('' if it is missing or not text).
function str(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// Turn a URL id like "12" into the number 12, or null if it is not a positive whole number.
function toId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Accept '' (no date) or a real YYYY-MM-DD date. Returns the date, null for empty, or false if invalid.
function dateOrNull(value) {
  const v = str(value);
  if (v === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) return false;
  return v;
}

// Middleware: stop anyone who is not logged in.
function requireLogin(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  next();
}

// Load a project ONLY if it belongs to the logged-in user.
// Every project page uses this, so one user can never open another user's project
// by changing the number in the URL.
async function loadProject(req) {
  const projectId = toId(req.params.id);
  if (!projectId) return null;
  const [rows] = await pool.query(
    'SELECT * FROM projects WHERE id = ? AND user_id = ?',
    [projectId, req.session.user.id]
  );
  return rows[0] || null;
}

// Store a one-time message to show on the next page.
function flash(req, type, text) {
  req.session.flash = { type, text };
}

module.exports = { str, toId, dateOrNull, requireLogin, loadProject, flash };
