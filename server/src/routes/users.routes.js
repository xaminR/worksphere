const express = require('express');
const bcrypt = require('bcrypt');
const { z } = require('zod');
const db = require('../db');
const { authenticate, requireRole, requirePermission } = require('../middleware/auth');
const { logActivity } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

// List users (employees or clients) with workload metrics for employees
router.get('/', requirePermission('teams.view'), async (req, res, next) => {
  try {
    const { role, search, department, active } = req.query;
    const where = ['u.deleted_at IS NULL'];
    const params = [];

    if (role) {
      where.push('r.slug = ?');
      params.push(role);
    }
    if (department) {
      where.push('u.department = ?');
      params.push(department);
    }
    if (active !== undefined && active !== '') {
      where.push('u.is_active = ?');
      params.push(active === 'true' || active === '1' ? 1 : 0);
    }
    if (search) {
      where.push('(LOWER(u.name) LIKE LOWER(?) OR LOWER(u.email) LIKE LOWER(?) OR LOWER(u.company_name) LIKE LOWER(?))');
      const s = `%${search}%`;
      params.push(s, s, s);
    }

    const users = await db.query(
      `SELECT u.id, u.name, u.email, u.phone, u.designation, u.department, u.company_name,
              u.avatar_url, u.is_active, u.last_login_at, u.created_at,
              r.id AS role_id, r.name AS role_name, r.slug AS role_slug
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE ${where.join(' AND ')}
       ORDER BY u.created_at DESC`,
      params
    );

    // Attach employee workload (FR-014)
    const today = new Date().toISOString().slice(0, 10);
    const enriched = await Promise.all(
      users.map(async (u) => {
        if (u.role_slug === 'client') {
          const projCount = await db.queryOne(
            'SELECT COUNT(*) AS count FROM projects WHERE client_id = ? AND deleted_at IS NULL',
            [u.id]
          );
          return { ...u, project_count: Number(projCount?.count || 0) };
        }
        const projStats = await db.queryOne(
          'SELECT COUNT(DISTINCT project_id) AS assigned_projects FROM project_members WHERE user_id = ?',
          [u.id]
        );
        const taskStats = await db.queryOne(
          `SELECT
             COUNT(*) AS total_tasks,
             SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_tasks,
             SUM(CASE WHEN status != 'Completed' THEN 1 ELSE 0 END) AS pending_tasks,
             SUM(CASE WHEN status != 'Completed' AND due_date IS NOT NULL AND due_date < ? THEN 1 ELSE 0 END) AS overdue_tasks
           FROM tasks
           WHERE assigned_to = ? AND deleted_at IS NULL`,
          [today, u.id]
        );
        return {
          ...u,
          workload: {
            assigned_projects: Number(projStats?.assigned_projects || 0),
            total_tasks: Number(taskStats?.total_tasks || 0),
            completed_tasks: Number(taskStats?.completed_tasks || 0),
            pending_tasks: Number(taskStats?.pending_tasks || 0),
            overdue_tasks: Number(taskStats?.overdue_tasks || 0),
          },
        };
      })
    );

    res.json({ users: enriched });
  } catch (err) {
    next(err);
  }
});

// Create employee or client account (FR-002, FR-012, FR-038)
router.post('/', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(8).default('Password123!'),
      role_slug: z.enum(['super_admin', 'manager', 'employee', 'client']),
      phone: z.string().optional().nullable(),
      designation: z.string().optional().nullable(),
      department: z.string().optional().nullable(),
      company_name: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid user data' });
    }

    const data = parsed.data;
    if (data.role_slug === 'super_admin' && req.user.role_slug !== 'super_admin') {
      return res.status(403).json({ error: 'Only Super Admin can create Super Admin accounts' });
    }

    const existing = await db.queryOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [data.email]);
    if (existing) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const role = await db.queryOne('SELECT id FROM roles WHERE slug = ?', [data.role_slug]);
    const hash = await bcrypt.hash(data.password, 10);

    const result = await db.execute(
      `INSERT INTO users (role_id, name, email, password_hash, phone, designation, department, company_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        role.id,
        data.name,
        data.email,
        hash,
        data.phone || null,
        data.designation || null,
        data.department || null,
        data.company_name || null,
      ]
    );

    await logActivity({
      userId: req.user.id,
      module: 'Users',
      entityType: 'user',
      entityId: result.insertId,
      action: 'CREATE_USER',
      details: `Created ${data.role_slug} account for ${data.email}`,
      ipAddress: req.ip,
    });

    const created = await db.queryOne(
      `SELECT u.id, u.name, u.email, u.phone, u.designation, u.department, u.company_name, u.is_active,
              r.id AS role_id, r.name AS role_name, r.slug AS role_slug
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`,
      [result.insertId]
    );
    res.status(201).json({ user: created });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    const { name, phone, designation, department, company_name, role_slug, is_active } = req.body;

    let roleIdSql = '';
    const params = [name || null, phone ?? null, designation ?? null, department ?? null, company_name ?? null];

    if (role_slug) {
      if (role_slug === 'super_admin' && req.user.role_slug !== 'super_admin') {
        return res.status(403).json({ error: 'Only Super Admin can assign Super Admin role' });
      }
      const role = await db.queryOne('SELECT id FROM roles WHERE slug = ?', [role_slug]);
      if (role) {
        roleIdSql = ', role_id = ?';
        params.push(role.id);
      }
    }

    let activeSql = '';
    if (is_active !== undefined) {
      activeSql = ', is_active = ?';
      params.push(is_active ? 1 : 0);
    }

    params.push(userId);

    await db.execute(
      `UPDATE users SET
        name = COALESCE(?, name),
        phone = ?,
        designation = ?,
        department = ?,
        company_name = ?
        ${roleIdSql}
        ${activeSql},
        updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND deleted_at IS NULL`,
      params
    );

    await logActivity({
      userId: req.user.id,
      module: 'Users',
      entityType: 'user',
      entityId: userId,
      action: 'UPDATE_USER',
      details: `Updated user #${userId}`,
      ipAddress: req.ip,
    });

    const updated = await db.queryOne(
      `SELECT u.id, u.name, u.email, u.phone, u.designation, u.department, u.company_name, u.is_active,
              r.id AS role_id, r.name AS role_name, r.slug AS role_slug
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`,
      [userId]
    );
    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

// BR-012: Deactivate without deleting historical project/task records
router.patch('/:id/deactivate', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    if (userId === req.user.id) {
      return res.status(400).json({ error: 'Cannot deactivate your own account' });
    }
    const { is_active } = req.body;
    const nextState = is_active === undefined ? 0 : is_active ? 1 : 0;

    await db.execute('UPDATE users SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [nextState, userId]);
    await logActivity({
      userId: req.user.id,
      module: 'Users',
      entityType: 'user',
      entityId: userId,
      action: nextState ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
      details: `Set user #${userId} active=${nextState}`,
      ipAddress: req.ip,
    });

    res.json({ message: nextState ? 'User activated' : 'User deactivated', is_active: Boolean(nextState) });
  } catch (err) {
    next(err);
  }
});

// Roles & Permissions Management
router.get('/roles/all', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const roles = await db.query('SELECT * FROM roles ORDER BY id ASC');
    const permissions = await db.query('SELECT * FROM permissions ORDER BY module, code');
    const mappings = await db.query('SELECT role_id, permission_id FROM role_permissions');

    const rolesWithPerms = roles.map((r) => ({
      ...r,
      permission_ids: mappings.filter((m) => m.role_id === r.id).map((m) => m.permission_id),
    }));

    res.json({ roles: rolesWithPerms, permissions });
  } catch (err) {
    next(err);
  }
});

router.put('/roles/:roleId/permissions', requireRole('super_admin'), async (req, res, next) => {
  try {
    const roleId = Number(req.params.roleId);
    const { permission_ids } = req.body;
    if (!Array.isArray(permission_ids)) {
      return res.status(400).json({ error: 'permission_ids array required' });
    }

    await db.transaction(async (tx) => {
      await tx.execute('DELETE FROM role_permissions WHERE role_id = ?', [roleId]);
      for (const pid of permission_ids) {
        await tx.execute('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [roleId, pid]);
      }
    });

    await logActivity({
      userId: req.user.id,
      module: 'Settings',
      entityType: 'role',
      entityId: roleId,
      action: 'UPDATE_ROLE_PERMISSIONS',
      details: `Updated permissions for role #${roleId}`,
      ipAddress: req.ip,
    });

    res.json({ message: 'Permissions updated' });
  } catch (err) {
    next(err);
  }
});

// Company Settings & Audit Logs
router.get('/settings/company', async (req, res, next) => {
  try {
    const settings = await db.queryOne('SELECT * FROM company_settings LIMIT 1');
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.put('/settings/company', requireRole('super_admin'), async (req, res, next) => {
  try {
    const { company_name, currency_code, currency_symbol, timezone, client_invoices_enabled } = req.body;
    await db.execute(
      `UPDATE company_settings SET
        company_name = COALESCE(?, company_name),
        currency_code = COALESCE(?, currency_code),
        currency_symbol = COALESCE(?, currency_symbol),
        timezone = COALESCE(?, timezone),
        client_invoices_enabled = COALESCE(?, client_invoices_enabled),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = 1`,
      [company_name || null, currency_code || null, currency_symbol || null, timezone || null, client_invoices_enabled ?? null]
    );
    const settings = await db.queryOne('SELECT * FROM company_settings LIMIT 1');
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.get('/audit/logs', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const logs = await db.query(
      `SELECT a.*, u.name AS user_name, u.email AS user_email
       FROM activity_logs a
       LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC
       LIMIT 100`
    );
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
