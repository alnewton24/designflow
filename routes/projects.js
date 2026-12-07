// routes/projects.js - dashboard, projects, ideas, tasks, files and backup export.
// Every route here requires login, and every project route checks ownership with loadProject().
const express = require('express');
const { pool } = require('../db');
const { str, toId, dateOrNull, requireLogin, loadProject, flash } = require('../helpers');

const router = express.Router();
router.use(['/dashboard', '/projects'], requireLogin);

const TABS = ['ideas', 'mindmap', 'tasks', 'files'];
const STATUSES = ['todo', 'in_progress', 'done'];

function notFound(res) {
  return res.status(404).render('error', { title: 'Not found', message: 'Project not found.' });
}

// ---------- Dashboard ----------
router.get('/dashboard', async (req, res) => {
  const [projects] = await pool.query(
    `SELECT p.*,
       (SELECT COUNT(*) FROM ideas i WHERE i.project_id = p.id) AS idea_count,
       (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS task_count,
       (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'done') AS done_count
     FROM projects p
     WHERE p.user_id = ?
     ORDER BY p.created_at DESC`,
    [req.session.user.id]
  );
  res.render('dashboard', { title: 'Dashboard', projects });
});

// ---------- Projects ----------
router.post('/projects', async (req, res) => {
  const name = str(req.body.name);
  const description = str(req.body.description);
  const deadline = dateOrNull(req.body.deadline);

  if (!name || name.length > 100 || description.length > 2000 || deadline === false) {
    flash(req, 'error', 'Project needs a name (up to 100 characters) and a valid date.');
    return res.redirect('/dashboard');
  }
  const [result] = await pool.query(
    'INSERT INTO projects (user_id, name, description, deadline) VALUES (?, ?, ?, ?)',
    [req.session.user.id, name, description, deadline]
  );
  res.redirect(`/projects/${result.insertId}`);
});

router.get('/projects/:id', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  const tab = TABS.includes(req.query.tab) ? req.query.tab : 'ideas';

  const [ideas] = await pool.query(
    'SELECT * FROM ideas WHERE project_id = ? ORDER BY category, created_at', [project.id]
  );
  const [links] = await pool.query(
    'SELECT id, from_idea, to_idea FROM idea_links WHERE project_id = ?', [project.id]
  );
  const [tasks] = await pool.query(
    `SELECT t.*, i.title AS idea_title
     FROM tasks t LEFT JOIN ideas i ON t.idea_id = i.id
     WHERE t.project_id = ?
     ORDER BY FIELD(t.status, 'todo', 'in_progress', 'done'), t.due_date IS NULL, t.due_date`,
    [project.id]
  );
  const [files] = await pool.query(
    'SELECT * FROM files WHERE project_id = ? ORDER BY file_name', [project.id]
  );

  // Group ideas by category for the Ideas tab.
  const groups = {};
  for (const idea of ideas) {
    (groups[idea.category] = groups[idea.category] || []).push(idea);
  }

  const done = tasks.filter((t) => t.status === 'done').length;
  const progress = tasks.length ? Math.round((done / tasks.length) * 100) : 0;

  // Data for the mind map script. Replacing "<" stops any idea text
  // from closing the <script> tag early (an XSS trick).
  const mapJson = JSON.stringify({
    projectId: project.id,
    ideas: ideas.map((i) => ({ id: i.id, title: i.title, category: i.category, x: i.pos_x, y: i.pos_y })),
    links,
  }).replace(/</g, '\\u003c');

  res.render('project', {
    title: project.name, project, tab, ideas, groups, tasks, files, done, progress, mapJson,
  });
});

router.get('/projects/:id/edit', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  res.render('edit_project', { title: 'Edit project', project });
});

router.post('/projects/:id/edit', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  const name = str(req.body.name);
  const description = str(req.body.description);
  const deadline = dateOrNull(req.body.deadline);

  if (!name || name.length > 100 || description.length > 2000 || deadline === false) {
    flash(req, 'error', 'Project needs a name (up to 100 characters) and a valid date.');
    return res.redirect(`/projects/${project.id}/edit`);
  }
  await pool.query(
    'UPDATE projects SET name = ?, description = ?, deadline = ? WHERE id = ?',
    [name, description, deadline, project.id]
  );
  flash(req, 'success', 'Project updated.');
  res.redirect(`/projects/${project.id}`);
});

router.post('/projects/:id/delete', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  await pool.query('DELETE FROM projects WHERE id = ?', [project.id]); // CASCADE removes its contents
  flash(req, 'success', `Deleted "${project.name}".`);
  res.redirect('/dashboard');
});

// ---------- Ideas ----------
function readIdea(body) {
  const title = str(body.title);
  const notes = str(body.notes);
  const category = str(body.category) || 'General';
  const valid = title && title.length <= 150 && notes.length <= 5000 && category.length <= 50;
  return { title, notes, category, valid };
}

router.post('/projects/:id/ideas', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  const idea = readIdea(req.body);
  if (!idea.valid) {
    flash(req, 'error', 'An idea needs a title (up to 150 characters).');
  } else {
    await pool.query(
      'INSERT INTO ideas (project_id, title, notes, category) VALUES (?, ?, ?, ?)',
      [project.id, idea.title, idea.notes, idea.category]
    );
  }
  res.redirect(`/projects/${project.id}?tab=ideas`);
});

router.get('/projects/:id/ideas/:ideaId/edit', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  const [rows] = await pool.query(
    'SELECT * FROM ideas WHERE id = ? AND project_id = ?', [toId(req.params.ideaId), project.id]
  );
  if (!rows[0]) return notFound(res);
  res.render('edit_idea', { title: 'Edit idea', project, idea: rows[0] });
});

router.post('/projects/:id/ideas/:ideaId/edit', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  const ideaId = toId(req.params.ideaId);
  const idea = readIdea(req.body);
  if (!idea.valid) {
    flash(req, 'error', 'An idea needs a title (up to 150 characters).');
    return res.redirect(`/projects/${project.id}/ideas/${ideaId}/edit`);
  }
  await pool.query(
    'UPDATE ideas SET title = ?, notes = ?, category = ? WHERE id = ? AND project_id = ?',
    [idea.title, idea.notes, idea.category, ideaId, project.id]
  );
  res.redirect(`/projects/${project.id}?tab=ideas`);
});

router.post('/projects/:id/ideas/:ideaId/delete', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  await pool.query('DELETE FROM ideas WHERE id = ? AND project_id = ?', [toId(req.params.ideaId), project.id]);
  res.redirect(`/projects/${project.id}?tab=ideas`);
});

// ---------- Tasks ----------
router.post('/projects/:id/tasks', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  const title = str(req.body.title);
  const dueDate = dateOrNull(req.body.due_date);
  let ideaId = toId(req.body.idea_id);

  // A task may come from an idea, but only an idea in THIS project.
  if (ideaId) {
    const [rows] = await pool.query('SELECT id FROM ideas WHERE id = ? AND project_id = ?', [ideaId, project.id]);
    if (!rows[0]) ideaId = null;
  }
  if (!title || title.length > 150 || dueDate === false) {
    flash(req, 'error', 'A task needs a title (up to 150 characters) and a valid date.');
  } else {
    await pool.query(
      'INSERT INTO tasks (project_id, idea_id, title, due_date) VALUES (?, ?, ?, ?)',
      [project.id, ideaId, title, dueDate]
    );
  }
  res.redirect(`/projects/${project.id}?tab=tasks`);
});

router.post('/projects/:id/tasks/:taskId/status', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  const status = str(req.body.status);
  if (STATUSES.includes(status)) {
    await pool.query(
      'UPDATE tasks SET status = ? WHERE id = ? AND project_id = ?',
      [status, toId(req.params.taskId), project.id]
    );
  }
  res.redirect(`/projects/${project.id}?tab=tasks`);
});

router.post('/projects/:id/tasks/:taskId/delete', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  await pool.query('DELETE FROM tasks WHERE id = ? AND project_id = ?', [toId(req.params.taskId), project.id]);
  res.redirect(`/projects/${project.id}?tab=tasks`);
});

// ---------- Files (records of where files are, not the files themselves) ----------
router.post('/projects/:id/files', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  const fileName = str(req.body.file_name);
  const fileType = str(req.body.file_type);
  const location = str(req.body.location);
  const notes = str(req.body.notes);

  if (!fileName || fileName.length > 255 || fileType.length > 50 || location.length > 500 || notes.length > 1000) {
    flash(req, 'error', 'A file entry needs a name, and each field has a length limit.');
  } else {
    await pool.query(
      'INSERT INTO files (project_id, file_name, file_type, location, notes) VALUES (?, ?, ?, ?, ?)',
      [project.id, fileName, fileType, location, notes]
    );
  }
  res.redirect(`/projects/${project.id}?tab=files`);
});

router.post('/projects/:id/files/:fileId/delete', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  await pool.query('DELETE FROM files WHERE id = ? AND project_id = ?', [toId(req.params.fileId), project.id]);
  res.redirect(`/projects/${project.id}?tab=files`);
});

// ---------- Backup export ----------
// Downloads the whole project as a JSON file the designer can keep offline.
router.get('/projects/:id/export', async (req, res) => {
  const project = await loadProject(req);
  if (!project) return notFound(res);
  const [ideas] = await pool.query('SELECT * FROM ideas WHERE project_id = ?', [project.id]);
  const [links] = await pool.query('SELECT * FROM idea_links WHERE project_id = ?', [project.id]);
  const [tasks] = await pool.query('SELECT * FROM tasks WHERE project_id = ?', [project.id]);
  const [files] = await pool.query('SELECT * FROM files WHERE project_id = ?', [project.id]);

  const backup = { exportedAt: new Date().toISOString(), project, ideas, links, tasks, files };
  res.attachment(`designflow-project-${project.id}.json`);
  res.type('application/json').send(JSON.stringify(backup, null, 2));
});

module.exports = router;
