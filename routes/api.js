// routes/api.js - small JSON endpoints used by the mind map (public/mindmap.js).
// The mind map saves changes in the background with fetch(), so these return JSON, not pages.
const express = require('express');
const { pool } = require('../db');
const { toId, loadProject } = require('../helpers');

const router = express.Router();

// Same login rule as the pages, but answer with JSON.
router.use((req, res, next) => {
  if (!req.session.user) return res.status(401).json({ error: 'Not logged in' });
  next();
});

// Save where an idea bubble was dragged to.
router.post('/projects/:id/ideas/:ideaId/position', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const x = Math.round(Number(req.body.x));
  const y = Math.round(Number(req.body.y));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return res.status(400).json({ error: 'Bad position' });

  // Keep positions inside the drawing area.
  const clampedX = Math.min(Math.max(x, 0), 2000);
  const clampedY = Math.min(Math.max(y, 0), 1200);
  await pool.query(
    'UPDATE ideas SET pos_x = ?, pos_y = ? WHERE id = ? AND project_id = ?',
    [clampedX, clampedY, toId(req.params.ideaId), project.id]
  );
  res.json({ ok: true });
});

// Connect two ideas.
router.post('/projects/:id/links', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  let a = toId(req.body.from);
  let b = toId(req.body.to);
  if (!a || !b || a === b) return res.status(400).json({ error: 'Pick two different ideas' });

  // Both ideas must belong to this project.
  const [rows] = await pool.query(
    'SELECT COUNT(*) AS n FROM ideas WHERE project_id = ? AND id IN (?, ?)', [project.id, a, b]
  );
  if (Number(rows[0].n) !== 2) return res.status(400).json({ error: 'Ideas not in this project' });

  // Links have no direction, so store the smaller id first. A→B and B→A become the same row,
  // and the UNIQUE key stops duplicates.
  if (a > b) [a, b] = [b, a];
  await pool.query(
    'INSERT IGNORE INTO idea_links (project_id, from_idea, to_idea) VALUES (?, ?, ?)',
    [project.id, a, b]
  );
  const [link] = await pool.query(
    'SELECT id, from_idea, to_idea FROM idea_links WHERE from_idea = ? AND to_idea = ?', [a, b]
  );
  res.json({ ok: true, link: link[0] });
});

// Remove a connection.
router.delete('/projects/:id/links/:linkId', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  await pool.query(
    'DELETE FROM idea_links WHERE id = ? AND project_id = ?', [toId(req.params.linkId), project.id]
  );
  res.json({ ok: true });
});

module.exports = router;
