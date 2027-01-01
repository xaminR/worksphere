const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { authenticate, requireRole, canAccessProject } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { generateCode, logActivity, createNotification, recalculateProjectProgress } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

// List projects (role-scoped: clients see only their own visible projects, employees see assigned projects)
router.get('/', async (req, res, next) => {
  try {
    const { status, search, client_id } = req.query;
    const where = ['p.deleted_at IS NULL'];
    const params = [];

    if (req.user.role_slug === 'client') {
      where.push('p.client_id = ? AND p.client_visible = 1');
      params.push(req.user.id);
    } else if (req.user.role_slug === 'employee') {
      where.push('(p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))');
      params.push(req.user.id, req.user.id);
    }

    if (status) {
      where.push('p.status = ?');
      params.push(status);
    }
    if (client_id && ['super_admin', 'manager'].includes(req.user.role_slug)) {
      where.push('p.client_id = ?');
      params.push(Number(client_id));
    }
    if (search) {
      where.push('(LOWER(p.name) LIKE LOWER(?) OR LOWER(p.project_code) LIKE LOWER(?))');
      const s = `%${search}%`;
      params.push(s, s);
    }

    const selectFinance = ['super_admin', 'manager'].includes(req.user.role_slug);
    const projects = await db.query(
      `SELECT p.id, p.project_code, p.name, p.client_id, p.lead_id, p.description, p.category,
              p.start_date, p.deadline, p.status, p.priority, p.manager_id, p.team_id,
              p.progress, p.manual_progress_override, p.client_visible, p.created_at,
              ${selectFinance ? 'p.planned_budget, p.agreed_revenue,' : ''}
              c.name AS client_name, c.company_name AS client_company,
              m.name AS manager_name, t.name AS team_name
       FROM projects p
       JOIN users c ON c.id = p.client_id
       LEFT JOIN users m ON m.id = p.manager_id
       LEFT JOIN teams t ON t.id = p.team_id
       WHERE ${where.join(' AND ')}
       ORDER BY p.created_at DESC`,
      params
    );

    res.json({ projects });
  } catch (err) {
    next(err);
  }
});

// Create project (BR-001: must be linked to a client)
router.post('/', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      client_id: z.coerce.number().int().positive(),
      description: z.string().optional().nullable(),
      category: z.string().optional().nullable(),
      start_date: z.string().optional().nullable(),
      deadline: z.string().optional().nullable(),
      status: z.enum(['Planning', 'Not Started', 'In Progress', 'On Hold', 'Under Review', 'Completed', 'Cancelled']).default('Planning'),
      priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
      manager_id: z.coerce.number().int().optional().nullable(),
      team_id: z.coerce.number().int().optional().nullable(),
      planned_budget: z.coerce.number().min(0).default(0),
      agreed_revenue: z.coerce.number().min(0).default(0),
      member_ids: z.array(z.coerce.number().int()).optional().default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid project data' });
    }

    const d = parsed.data;
    const client = await db.queryOne("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND r.slug = 'client' AND u.deleted_at IS NULL", [d.client_id]);
    if (!client) {
      return res.status(400).json({ error: 'Valid client account is required (BR-001)' });
    }

    const projectCode = generateCode('PRJ');
    const managerId = d.manager_id || req.user.id;

    const projectId = await db.transaction(async (tx) => {
      const pRes = await tx.execute(
        `INSERT INTO projects (project_code, name, client_id, description, category, start_date, deadline, status, priority, manager_id, team_id, planned_budget, agreed_revenue)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          projectCode, d.name, d.client_id, d.description || null, d.category || null,
          d.start_date || null, d.deadline || null, d.status, d.priority,
          managerId, d.team_id || null, d.planned_budget, d.agreed_revenue,
        ]
      );
      const id = pRes.insertId;

      const uniqueMembers = new Set([...d.member_ids, managerId]);
      for (const uid of uniqueMembers) {
        await tx.execute('INSERT INTO project_members (project_id, user_id, responsibility) VALUES (?, ?, ?)', [
          id,
          uid,
          uid === managerId ? 'Project Manager' : 'Team Member',
        ]);
      }

      // Dual channels (BR-006 / FR-044)
      await tx.execute('INSERT INTO chat_channels (project_id, name, channel_type) VALUES (?, ?, ?)', [id, `${d.name} - Internal Team`, 'internal']);
      await tx.execute('INSERT INTO chat_channels (project_id, name, channel_type) VALUES (?, ?, ?)', [id, `${d.name} - Client Channel`, 'client']);
      return id;
    });

    for (const uid of d.member_ids) {
      await createNotification({
        userId: uid,
        type: 'project_assigned',
        title: 'New Project Assignment',
        message: `You were assigned to project "${d.name}"`,
        link: `/projects/${projectId}`,
      });
    }

    await logActivity({
      userId: req.user.id,
      module: 'Projects',
      entityType: 'project',
      entityId: projectId,
      action: 'CREATE_PROJECT',
      details: `Created project ${projectCode} (${d.name})`,
      ipAddress: req.ip,
    });

    const project = await db.queryOne('SELECT * FROM projects WHERE id = ?', [projectId]);
    res.status(201).json({ project });
  } catch (err) {
    next(err);
  }
});

// Project overview (FR-018, with BR-014 client isolation)
router.get('/:id', async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    if (!(await canAccessProject(req.user, projectId))) {
      return res.status(403).json({ error: 'Access denied to this project' });
    }

    const isClient = req.user.role_slug === 'client';
    const isFinance = ['super_admin', 'manager'].includes(req.user.role_slug);

    const project = await db.queryOne(
      `SELECT p.*, c.name AS client_name, c.email AS client_email, c.company_name AS client_company,
              m.name AS manager_name, t.name AS team_name
       FROM projects p
       JOIN users c ON c.id = p.client_id
       LEFT JOIN users m ON m.id = p.manager_id
       LEFT JOIN teams t ON t.id = p.team_id
       WHERE p.id = ? AND p.deleted_at IS NULL`,
      [projectId]
    );
    if (!project) return res.status(404).json({ error: 'Project not found' });

    if (!isFinance) {
      delete project.planned_budget;
      delete project.agreed_revenue;
    }

    const members = await db.query(
      `SELECT u.id, u.name, u.email, u.designation, u.department, u.avatar_url, pm.responsibility
       FROM project_members pm
       JOIN users u ON u.id = pm.user_id
       WHERE pm.project_id = ?`,
      [projectId]
    );

    const tasks = await db.query(
      `SELECT t.*, u.name AS assigned_name
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assigned_to
       WHERE t.project_id = ? AND t.deleted_at IS NULL
       ORDER BY t.position ASC, t.due_date ASC`,
      [projectId]
    );

    const milestones = await db.query(
      `SELECT ms.*, u.name AS responsible_name
       FROM milestones ms
       LEFT JOIN users u ON u.id = ms.responsible_user_id
       WHERE ms.project_id = ?
       ORDER BY ms.due_date ASC`,
      [projectId]
    );

    const files = await db.query(
      `SELECT pf.*, u.name AS uploaded_by_name
       FROM project_files pf
       LEFT JOIN users u ON u.id = pf.uploaded_by
       WHERE pf.project_id = ? ${isClient ? 'AND pf.client_visible = 1' : ''}
       ORDER BY pf.created_at DESC`,
      [projectId]
    );

    const feedback = await db.query(
      `SELECT cf.*, u.name AS client_name
       FROM client_feedback cf
       JOIN users u ON u.id = cf.client_id
       WHERE cf.project_id = ?
       ORDER BY cf.created_at DESC`,
      [projectId]
    );

    let budgetSummary = null;
    if (isFinance) {
      const budgetRows = await db.query('SELECT * FROM project_budgets WHERE project_id = ?', [projectId]);
      const expRow = await db.queryOne(
        "SELECT COALESCE(SUM(amount), 0) AS total_expenses FROM expenses WHERE project_id = ? AND deleted_at IS NULL AND approval_status != 'Rejected'",
        [projectId]
      );
      const revRow = await db.queryOne(
        'SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE project_id = ?',
        [projectId]
      );
      const invRow = await db.queryOne(
        'SELECT COALESCE(SUM(amount), 0) AS total_invoiced FROM invoices WHERE project_id = ?',
        [projectId]
      );
      const planned = budgetRows.reduce((acc, b) => acc + Number(b.planned_amount), 0) || Number(project.planned_budget || 0);
      const actual = Number(expRow?.total_expenses || 0);
      budgetSummary = {
        planned_budget: planned,
        actual_expenses: actual,
        remaining_budget: planned - actual,
        utilization_pct: planned > 0 ? Math.round((actual / planned) * 10000) / 100 : 0,
        total_invoiced: Number(invRow?.total_invoiced || 0),
        total_received: Number(revRow?.total_paid || 0),
        categories: budgetRows,
      };
    }

    const activities = isClient
      ? []
      : await db.query(
          `SELECT a.*, u.name AS user_name
           FROM activity_logs a
           LEFT JOIN users u ON u.id = a.user_id
           WHERE a.entity_type IN ('project', 'task', 'milestone') AND a.entity_id = ?
           ORDER BY a.created_at DESC LIMIT 30`,
          [projectId]
        );

    res.json({
      project,
      members,
      tasks,
      milestones,
      files,
      feedback,
      budgetSummary,
      activities,
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    const d = req.body;
    await db.execute(
      `UPDATE projects SET
        name = COALESCE(?, name),
        description = COALESCE(?, description),
        category = COALESCE(?, category),
        start_date = COALESCE(?, start_date),
        deadline = COALESCE(?, deadline),
        status = COALESCE(?, status),
        priority = COALESCE(?, priority),
        manager_id = COALESCE(?, manager_id),
        team_id = COALESCE(?, team_id),
        planned_budget = COALESCE(?, planned_budget),
        agreed_revenue = COALESCE(?, agreed_revenue),
        progress = COALESCE(?, progress),
        manual_progress_override = COALESCE(?, manual_progress_override),
        client_visible = COALESCE(?, client_visible),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND deleted_at IS NULL`,
      [
        d.name || null, d.description ?? null, d.category ?? null,
        d.start_date ?? null, d.deadline ?? null, d.status || null, d.priority || null,
        d.manager_id ?? null, d.team_id ?? null, d.planned_budget ?? null,
        d.agreed_revenue ?? null, d.progress ?? null,
        d.manual_progress_override !== undefined ? (d.manual_progress_override ? 1 : 0) : null,
        d.client_visible !== undefined ? (d.client_visible ? 1 : 0) : null,
        projectId,
      ]
    );

    if (d.status === 'Completed') {
      const p = await db.queryOne('SELECT name, client_id FROM projects WHERE id = ?', [projectId]);
      if (p?.client_id) {
        await createNotification({
          userId: p.client_id,
          type: 'project_completed',
          title: 'Project Completed',
          message: `Project "${p.name}" has been marked as Completed.`,
          link: `/projects/${projectId}`,
        });
      }
    }

    await logActivity({
      userId: req.user.id,
      module: 'Projects',
      entityType: 'project',
      entityId: projectId,
      action: 'UPDATE_PROJECT',
      details: `Updated project #${projectId}`,
      ipAddress: req.ip,
    });

    const project = await db.queryOne('SELECT * FROM projects WHERE id = ?', [projectId]);
    res.json({ project });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    await db.execute('UPDATE projects SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?', [projectId]);
    res.json({ message: 'Project archived' });
  } catch (err) {
    next(err);
  }
});

// Assign team members to project
router.post('/:id/members', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    const { members } = req.body; // [{ user_id, responsibility }]
    if (!Array.isArray(members)) return res.status(400).json({ error: 'members array required' });

    await db.transaction(async (tx) => {
      await tx.execute('DELETE FROM project_members WHERE project_id = ?', [projectId]);
      for (const m of members) {
        await tx.execute(
          'INSERT INTO project_members (project_id, user_id, responsibility) VALUES (?, ?, ?)',
          [projectId, m.user_id, m.responsibility || 'Team Member']
        );
      }
    });
    res.json({ message: 'Project members updated' });
  } catch (err) {
    next(err);
  }
});

// Project Timeline & Gantt Data
router.get('/:id/timeline', async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    if (!(await canAccessProject(req.user, projectId))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const project = await db.queryOne('SELECT id, name, start_date, deadline, progress, status FROM projects WHERE id = ? AND deleted_at IS NULL', [projectId]);
    const tasks = await db.query(
      `SELECT t.*, u.name AS assigned_name
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assigned_to
       WHERE t.project_id = ? AND t.deleted_at IS NULL
       ORDER BY t.start_date ASC, t.due_date ASC`,
      [projectId]
    );
    const dependencies = await db.query(
      `SELECT td.task_id, td.depends_on_task_id
       FROM task_dependencies td
       JOIN tasks t ON t.id = td.task_id
       WHERE t.project_id = ?`,
      [projectId]
    );
    const milestones = await db.query('SELECT * FROM milestones WHERE project_id = ? ORDER BY due_date ASC', [projectId]);

    res.json({ project, tasks, dependencies, milestones });
  } catch (err) {
    next(err);
  }
});

// Milestones CRUD & Client Approval
router.post('/:id/milestones', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    const { title, description, due_date, responsible_user_id } = req.body;
    if (!title || !due_date) return res.status(400).json({ error: 'Title and due_date are required' });

    const resInsert = await db.execute(
      'INSERT INTO milestones (project_id, title, description, due_date, responsible_user_id) VALUES (?, ?, ?, ?, ?)',
      [projectId, title, description || null, due_date, responsible_user_id || null]
    );
    const milestone = await db.queryOne('SELECT * FROM milestones WHERE id = ?', [resInsert.insertId]);
    res.status(201).json({ milestone });
  } catch (err) {
    next(err);
  }
});

router.patch('/milestones/:milestoneId', async (req, res, next) => {
  try {
    const milestoneId = Number(req.params.milestoneId);
    const ms = await db.queryOne('SELECT * FROM milestones WHERE id = ?', [milestoneId]);
    if (!ms) return res.status(404).json({ error: 'Milestone not found' });

    if (!(await canAccessProject(req.user, ms.project_id))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const { status, due_date, client_approved, client_feedback } = req.body;
    if (req.user.role_slug === 'client') {
      await db.execute(
        'UPDATE milestones SET client_approved = ?, client_feedback = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [client_approved ? 1 : 0, client_feedback || null, milestoneId]
      );
    } else {
      await db.execute(
        `UPDATE milestones SET
          status = COALESCE(?, status),
          due_date = COALESCE(?, due_date),
          client_approved = COALESCE(?, client_approved),
          completed_at = CASE WHEN ? = 'Completed' THEN CURRENT_TIMESTAMP ELSE completed_at END,
          updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [status || null, due_date || null, client_approved ?? null, status || null, milestoneId]
      );
    }

    const updated = await db.queryOne('SELECT * FROM milestones WHERE id = ?', [milestoneId]);
    res.json({ milestone: updated });
  } catch (err) {
    next(err);
  }
});

// Upload project file
router.post('/:id/files', upload.single('file'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    if (!(await canAccessProject(req.user, projectId))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    if (!req.file) return res.status(400).json({ error: 'File is required' });

    const clientVisible = req.user.role_slug === 'client' ? 1 : req.body.client_visible ? 1 : 0;
    const resInsert = await db.execute(
      'INSERT INTO project_files (project_id, uploaded_by, file_name, file_url, mime_type, file_size, client_visible) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [projectId, req.user.id, req.file.originalname, `/uploads/${req.file.filename}`, req.file.mimetype, req.file.size, clientVisible]
    );

    const file = await db.queryOne('SELECT * FROM project_files WHERE id = ?', [resInsert.insertId]);
    res.status(201).json({ file });
  } catch (err) {
    next(err);
  }
});

// Client Feedback / Approval / Revision Request (FR-041)
router.post('/:id/feedback', async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    if (!(await canAccessProject(req.user, projectId))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const { feedback_type = 'Feedback', message, milestone_id } = req.body;
    if (!message) return res.status(400).json({ error: 'Feedback message is required' });

    const resInsert = await db.execute(
      'INSERT INTO client_feedback (project_id, client_id, milestone_id, feedback_type, message) VALUES (?, ?, ?, ?, ?)',
      [projectId, req.user.id, milestone_id || null, feedback_type, message]
    );

    const proj = await db.queryOne('SELECT name, manager_id FROM projects WHERE id = ?', [projectId]);
    if (proj?.manager_id) {
      await createNotification({
        userId: proj.manager_id,
        type: 'client_feedback',
        title: `Client ${feedback_type}: ${proj.name}`,
        message,
        link: `/projects/${projectId}`,
      });
    }

    const item = await db.queryOne('SELECT * FROM client_feedback WHERE id = ?', [resInsert.insertId]);
    res.status(201).json({ feedback: item });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
