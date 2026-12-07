// server.js - starts the app: settings, middleware, routes, error pages.
const path = require('path');
const express = require('express');
const session = require('express-session');
const { initDb } = require('./db');

const app = express();

app.set('view engine', 'ejs');                    // HTML pages are EJS templates in /views
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);                        // Railway sits behind a proxy; needed for secure cookies

app.use(express.urlencoded({ extended: false })); // read normal HTML form posts
app.use(express.json({ limit: '100kb' }));        // read JSON sent by the mind map script
app.use(express.static(path.join(__dirname, 'public'))); // CSS and browser JavaScript

// Sessions remember who is logged in. The browser only gets a random session id cookie;
// the user data stays on the server.
app.use(session({
  secret: process.env.SESSION_SECRET || 'dev-only-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,                                // JavaScript in the page cannot read the cookie
    sameSite: 'lax',                               // cookie is not sent on most cross-site requests
    secure: process.env.NODE_ENV === 'production', // HTTPS only when deployed
    maxAge: 1000 * 60 * 60 * 8,                    // log out after 8 hours
  },
}));

// Make the logged-in user and any one-time message available to every page.
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
});

app.get('/', (req, res) => res.redirect(req.session.user ? '/dashboard' : '/login'));
app.use(require('./routes/auth'));
app.use(require('./routes/projects'));
app.use('/api', require('./routes/api'));

// 404 for anything not matched above.
app.use((req, res) => {
  res.status(404).render('error', { title: 'Not found', message: 'That page does not exist.' });
});

// Express 5 sends errors from async route handlers here automatically.
// The user sees a friendly message; the details go only to the server log.
app.use((err, req, res, next) => {
  console.error(err);
  if (req.path.startsWith('/api/')) return res.status(500).json({ error: 'Server error' });
  res.status(500).render('error', { title: 'Error', message: 'Something went wrong. Please try again.' });
});

const PORT = process.env.PORT || 3000;
initDb()
  .then(() => app.listen(PORT, () => console.log(`DesignFlow running on http://localhost:${PORT}`)))
  .catch((err) => {
    console.error('Could not connect to the database:', err.message);
    process.exit(1);
  });
