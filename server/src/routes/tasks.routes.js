const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { authenticate, requireRole, canAccessProject } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { generateCode, logActivity, createNotification, recalculateProjectProgress } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

// List tasks (filtered by role, project, status, assignee)
router.get('/', async (req, res, next) => {
  try {
    const { project_id, status, assigned_to, priority, search } = req.query;
    const where = ['t.deleted_at IS NULL', 'p.deleted_at IS NULL'];
    const params = [];

    if (req.user.role_slug === 'client') {
      where.push('p.client_id = ? AND p.client_visible = 1');
      params.push(req.user.id);
    } else if (req.user.role_slug === 'employee' && req.query.mine === 'true') {
      where.push('t.assigned_to = ?');
      params.push(req.user.id);
    } else if (req.user.role_slug === 'employee') {
      where.push('(t.assigned_to = ? OR p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))');
      params.push(req.user.id, req.user.id, req.user.id);
    }

    if (project_id) { where.push('t.project_id = ?'); params.push(Number(project_id)); }
    if (status) { where.push('t.status = ?'); params.push(status); }
    if (assigned_to) { where.push('t.assigned_to = ?'); params.push(Number(assigned_to)); }
    if (priority) { where.push('t.priority = ?'); params.push(priority); }
    if (search) {
      where.push('(LOWER(t.title) LIKE LOWER(?) OR LOWER(t.task_code) LIKE LOWER(?))');
      const s = `%${search}%`;
      params.push(s, s);
    }

    const tasks = await db.query(
      `SELECT t.*, p.name AS project_name, p.project_code, u.name AS assigned_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN users u ON u.id = t.assigned_to
       WHERE ${where.join(' AND ')}
       ORDER BY t.position ASC, t.due_date ASC`,
      params
    );

    // Attach dependency info & incomplete prerequisite warnings (FR-023)
    const deps = await db.query(
      `SELECT td.task_id, td.depends_on_task_id, dt.title AS dep_title, dt.status AS dep_status
       FROM task_dependencies td
       JOIN tasks dt ON dt.id = td.depends_on_task_id`
    );

    const enriched = tasks.map((t) => {
      const taskDeps = deps.filter((d) => d.task_id === t.id);
      const hasIncompleteDependency = taskDeps.some((d) => d.dep_status !== 'Completed');
      return { ...t, dependencies: taskDeps, hasIncompleteDependency };
    });

    res.json({ tasks: enriched });
  } catch (err) {
    next(err);
  }
});

// Create task
router.post('/', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const schema = z.object({
      project_id: z.coerce.number().int().positive(),
      title: z.string().min(2),
      description: z.string().optional().nullable(),
      assigned_to: z.coerce.number().int().optional().nullable(),
      start_date: z.string().optional().nullable(),
      due_date: z.string().optional().nullable(),
      priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
      status: z.enum(['To Do', 'In Progress', 'Review', 'Completed', 'Blocked']).default('To Do'),
      estimated_hours: z.coerce.number().min(0).default(0),
      depends_on_ids: z.array(z.coerce.number().int()).optional().default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid task data' });
    }

    const d = parsed.data;
    const taskCode = generateCode('TSK');

    const taskId = await db.transaction(async (tx) => {
      const tRes = await tx.execute(
        `INSERT INTO tasks (task_code, project_id, title, description, assigned_to, start_date, due_date, priority, status, estimated_hours, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          taskCode, d.project_id, d.title, d.description || null, d.assigned_to || null,
          d.start_date || null, d.due_date || null, d.priority, d.status,
          d.estimated_hours, req.user.id,
        ]
      );
      const id = tRes.insertId;
      for (const depId of d.depends_on_ids) {
        if (depId !== id) {
          await tx.execute('INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES (?, ?)', [id, depId]);
        }
      }
      return id;
    });

    await recalculateProjectProgress(d.project_id);

    if (d.assigned_to) {
      await createNotification({
        userId: d.assigned_to,
        type: 'task_assigned',
        title: 'New Task Assigned',
        message: `You were assigned task "${d.title}"`,
        link: `/projects/${d.project_id}`,
      });
    }

    await logActivity({
      userId: req.user.id,
      module: 'Tasks',
      entityType: 'task',
      entityId: taskId,
      action: 'CREATE_TASK',
      details: `Created task ${taskCode}: ${d.title}`,
      ipAddress: req.ip,
    });

    const task = await db.queryOne('SELECT * FROM tasks WHERE id = ?', [taskId]);
    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
});

// Update task details
router.put('/:id', async (req, res, next) => {
  try {
    const taskId = Number(req.params.id);
    const existing = await db.queryOne('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL', [taskId]);
    if (!existing) return res.status(404).json({ error: 'Task not found' });

    if (req.user.role_slug === 'client') {
      return res.status(403).json({ error: 'Clients cannot modify tasks' });
    }
    if (req.user.role_slug === 'employee' && Number(existing.assigned_to) !== Number(req.user.id)) {
      return res.status(403).json({ error: 'Employees can only update tasks assigned to them (BR-004)' });
    }

    const d = req.body;
    await db.execute(
      `UPDATE tasks SET
        title = COALESCE(?, title),
        description = COALESCE(?, description),
        assigned_to = COALESCE(?, assigned_to),
        start_date = COALESCE(?, start_date),
        due_date = COALESCE(?, due_date),
        priority = COALESCE(?, priority),
        status = COALESCE(?, status),
        estimated_hours = COALESCE(?, estimated_hours),
        actual_hours = COALESCE(?, actual_hours),
        progress = COALESCE(?, progress),
        blocker_note = COALESCE(?, blocker_note),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        d.title || null, d.description ?? null, d.assigned_to ?? null,
        d.start_date ?? null, d.due_date ?? null, d.priority || null, d.status || null,
        d.estimated_hours ?? null, d.actual_hours ?? null, d.progress ?? null,
        d.blocker_note ?? null, taskId,
      ]
    );

    if (Array.isArray(d.depends_on_ids)) {
      await db.execute('DELETE FROM task_dependencies WHERE task_id = ?', [taskId]);
      for (const depId of d.depends_on_ids) {
        if (Number(depId) !== taskId) {
          await db.execute('INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES (?, ?)', [taskId, depId]);
        }
      }
    }

    await recalculateProjectProgress(existing.project_id);
    const task = await db.queryOne('SELECT * FROM tasks WHERE id = ?', [taskId]);
    res.json({ task });
  } catch (err) {
    next(err);
  }
});

// Kanban drag-and-drop status update
router.patch('/:id/status', async (req, res, next) => {
  try {
    const taskId = Number(req.params.id);
    const existing = await db.queryOne('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL', [taskId]);
    if (!existing) return res.status(404).json({ error: 'Task not found' });

    if (req.user.role_slug === 'client') {
      return res.status(403).json({ error: 'Clients cannot update task status' });
    }
    if (req.user.role_slug === 'employee' && Number(existing.assigned_to) !== Number(req.user.id)) {
      return res.status(403).json({ error: 'Employees can only update tasks assigned to them (BR-004)' });
    }

    const { status, blocker_note } = req.body;
    const progress = status === 'Completed' ? 100 : existing.progress;
    await db.execute(
      'UPDATE tasks SET status = ?, progress = ?, blocker_note = COALESCE(?, blocker_note), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [status, progress, blocker_note ?? null, taskId]
    );

    const projectProgress = await recalculateProjectProgress(existing.project_id);
    await logActivity({
      userId: req.user.id,
      module: 'Tasks',
      entityType: 'project',
      entityId: existing.project_id,
      action: 'TASK_STATUS_CHANGE',
      details: `Task "${existing.title}" moved from ${existing.status} to ${status}`,
      ipAddress: req.ip,
    });

    res.json({ message: 'Task status updated', projectProgress });
  } catch (err) {
    next(err);
  }
});

// Drag-and-drop timeline schedule update (FR-025, FR-026, BR-009, BR-010)
router.patch('/:id/schedule', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const taskId = Number(req.params.id);
    const existing = await db.queryOne('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL', [taskId]);
    if (!existing) return res.status(404).json({ error: 'Task not found' });

    const { start_date, due_date } = req.body;
    await db.execute(
      'UPDATE tasks SET start_date = COALESCE(?, start_date), due_date = COALESCE(?, due_date), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [start_date || null, due_date || null, taskId]
    );

    await logActivity({
      userId: req.user.id,
      module: 'Timeline',
      entityType: 'project',
      entityId: existing.project_id,
      action: 'TIMELINE_RESCHEDULE',
      details: `Rescheduled task "${existing.title}" to ${start_date || existing.start_date} -> ${due_date || existing.due_date}`,
      ipAddress: req.ip,
    });

    if (existing.assigned_to && due_date && due_date !== existing.due_date) {
      await createNotification({
        userId: existing.assigned_to,
        type: 'deadline_changed',
        title: 'Task Deadline Updated',
        message: `Deadline for "${existing.title}" changed to ${due_date}`,
        link: `/projects/${existing.project_id}`,
      });
    }

    const updated = await db.queryOne('SELECT * FROM tasks WHERE id = ?', [taskId]);
    res.json({ task: updated });
  } catch (err) {
    next(err);
  }
});

// Task comments & attachments
router.get('/:id/comments', async (req, res, next) => {
  try {
    const taskId = Number(req.params.id);
    const task = await db.queryOne('SELECT project_id FROM tasks WHERE id = ?', [taskId]);
    if (!task || !(await canAccessProject(req.user, task.project_id))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const comments = await db.query(
      `SELECT tc.*, u.name AS user_name, u.avatar_url
       FROM task_comments tc
       JOIN users u ON u.id = tc.user_id
       WHERE tc.task_id = ?
       ORDER BY tc.created_at ASC`,
      [taskId]
    );
    res.json({ comments });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/comments', upload.single('attachment'), async (req, res, next) => {
  try {
    const taskId = Number(req.params.id);
    const task = await db.queryOne('SELECT project_id FROM tasks WHERE id = ?', [taskId]);
    if (!task || !(await canAccessProject(req.user, task.project_id))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const { comment } = req.body;
    if (!comment && !req.file) return res.status(400).json({ error: 'Comment or attachment required' });

    const resInsert = await db.execute(
      'INSERT INTO task_comments (task_id, user_id, comment, attachment_url, attachment_name) VALUES (?, ?, ?, ?, ?)',
      [
        taskId,
        req.user.id,
        comment || '',
        req.file ? `/uploads/${req.file.filename}` : null,
        req.file ? req.file.originalname : null,
      ]
    );
    const created = await db.queryOne(
      'SELECT tc.*, u.name AS user_name FROM task_comments tc JOIN users u ON u.id = tc.user_id WHERE tc.id = ?',
      [resInsert.insertId]
    );
    res.status(201).json({ comment: created });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const taskId = Number(req.params.id);
    const existing = await db.queryOne('SELECT project_id FROM tasks WHERE id = ?', [taskId]);
    await db.execute('UPDATE tasks SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?', [taskId]);
    if (existing) await recalculateProjectProgress(existing.project_id);
    res.json({ message: 'Task deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
