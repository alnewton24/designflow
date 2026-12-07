// routes/auth.js - register, log in, log out.
const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { str } = require('../helpers');

const router = express.Router();

// Replace the session with a fresh one and store the user in it.
// A new session id at login prevents "session fixation" (an attacker planting a known id).
function startSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.user = { id: user.id, username: user.username };
      req.session.save((err2) => (err2 ? reject(err2) : resolve()));
    });
  });
}

router.get('/register', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('register', { title: 'Create account', error: null, values: {} });
});

router.post('/register', async (req, res) => {
  const username = str(req.body.username);
  const email = str(req.body.email).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const confirm = typeof req.body.confirm === 'string' ? req.body.confirm : '';
  const values = { username, email };

  let error = null;
  if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) {
    error = 'Username must be 3-30 characters: letters, numbers or underscores.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
    error = 'Please enter a valid email address.';
  } else if (password.length < 8 || password.length > 72) {
    error = 'Password must be 8-72 characters.';
  } else if (password !== confirm) {
    error = 'Passwords do not match.';
  }
  if (error) return res.status(400).render('register', { title: 'Create account', error, values });

  const [existing] = await pool.query(
    'SELECT id FROM users WHERE username = ? OR email = ?', [username, email]
  );
  if (existing.length > 0) {
    return res.status(400).render('register', {
      title: 'Create account', error: 'That username or email is already in use.', values,
    });
  }

  // Never store the password itself. bcrypt adds a random salt and is slow on purpose,
  // which makes guessing passwords from a stolen database very expensive.
  const passwordHash = await bcrypt.hash(password, 12);
  const [result] = await pool.query(
    'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
    [username, email, passwordHash]
  );

  await startSession(req, { id: result.insertId, username });
  res.redirect('/dashboard');
});

router.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('login', { title: 'Log in', error: null, values: {} });
});

router.post('/login', async (req, res) => {
  const username = str(req.body.username);
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  const [rows] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
  const user = rows[0];
  const ok = user ? await bcrypt.compare(password, user.password_hash) : false;

  if (!ok) {
    // Same message whether the username or the password is wrong,
    // so an attacker cannot find out which usernames exist.
    return res.status(401).render('login', {
      title: 'Log in', error: 'Invalid username or password.', values: { username },
    });
  }

  await startSession(req, user);
  res.redirect('/dashboard');
});

// POST (not GET) so another site cannot log you out just by linking to a URL.
router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('connect.sid');
    res.redirect('/login');
  });
});

module.exports = router;
