const express = require('express');
const db = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// Role-based Dashboard Data (Section 4)
router.get('/', async (req, res, next) => {
  try {
    const role = req.user.role_slug;
    const today = new Date().toISOString().slice(0, 10);

    if (role === 'client') {
      const projects = await db.query(
        `SELECT id, project_code, name, status, progress, deadline, start_date
         FROM projects
         WHERE client_id = ? AND client_visible = 1 AND deleted_at IS NULL
         ORDER BY created_at DESC`,
        [req.user.id]
      );
      const milestones = await db.query(
        `SELECT ms.*, p.name AS project_name
         FROM milestones ms
         JOIN projects p ON p.id = ms.project_id
         WHERE p.client_id = ? AND p.client_visible = 1 AND p.deleted_at IS NULL
         ORDER BY ms.due_date ASC`,
        [req.user.id]
      );
      const feedback = await db.query(
        `SELECT cf.*, p.name AS project_name
         FROM client_feedback cf
         JOIN projects p ON p.id = cf.project_id
         WHERE cf.client_id = ?
         ORDER BY cf.created_at DESC LIMIT 10`,
        [req.user.id]
      );
      return res.json({
        role,
        kpis: {
          activeProjects: projects.filter((p) => !['Completed', 'Cancelled'].includes(p.status)).length,
          completedProjects: projects.filter((p) => p.status === 'Completed').length,
          upcomingMilestones: milestones.filter((m) => m.status !== 'Completed').length,
          pendingApprovals: milestones.filter((m) => m.status === 'Completed' && !m.client_approved).length,
        },
        projects,
        milestones,
        feedback,
      });
    }

    if (role === 'employee') {
      const projects = await db.query(
        `SELECT p.id, p.project_code, p.name, p.status, p.progress, p.deadline
         FROM projects p
         WHERE p.deleted_at IS NULL
           AND (p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))
         ORDER BY p.deadline ASC`,
        [req.user.id, req.user.id]
      );
      const tasks = await db.query(
        `SELECT t.*, p.name AS project_name
         FROM tasks t JOIN projects p ON p.id = t.project_id
         WHERE t.assigned_to = ? AND t.deleted_at IS NULL AND p.deleted_at IS NULL
         ORDER BY t.due_date ASC`,
        [req.user.id]
      );
      return res.json({
        role,
        kpis: {
          assignedProjects: projects.length,
          pendingTasks: tasks.filter((t) => t.status !== 'Completed').length,
          dueToday: tasks.filter((t) => t.status !== 'Completed' && t.due_date === today).length,
          overdueTasks: tasks.filter((t) => t.status !== 'Completed' && t.due_date && t.due_date < today).length,
          completedTasks: tasks.filter((t) => t.status === 'Completed').length,
        },
        projects,
        tasks,
      });
    }

    // Super Admin & Admin / Manager Dashboard (Section 4.1)
    const leadStats = await db.queryOne(
      `SELECT
         COUNT(*) AS total_leads,
         SUM(CASE WHEN ls.slug = 'new' THEN 1 ELSE 0 END) AS new_leads,
         SUM(CASE WHEN ls.is_won = 1 THEN 1 ELSE 0 END) AS converted_leads
       FROM leads l JOIN lead_statuses ls ON ls.id = l.status_id
       WHERE l.deleted_at IS NULL`
    );
    const projStats = await db.queryOne(
      `SELECT
         SUM(CASE WHEN status NOT IN ('Completed', 'Cancelled') THEN 1 ELSE 0 END) AS active_projects,
         SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_projects
       FROM projects WHERE deleted_at IS NULL`
    );
    const empStats = await db.queryOne(
      `SELECT COUNT(*) AS total_employees
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE r.slug IN ('super_admin', 'manager', 'employee') AND u.deleted_at IS NULL AND u.is_active = 1`
    );

    const revRow = await db.queryOne('SELECT COALESCE(SUM(amount), 0) AS total_revenue FROM payments');
    const expRow = await db.queryOne("SELECT COALESCE(SUM(amount), 0) AS total_expenses FROM expenses WHERE deleted_at IS NULL AND approval_status != 'Rejected'");
    const invRow = await db.queryOne('SELECT COALESCE(SUM(amount), 0) AS total_invoiced FROM invoices');

    const totalRevenue = Number(revRow?.total_revenue || 0);
    const totalExpenses = Number(expRow?.total_expenses || 0);
    const netProfit = totalRevenue - totalExpenses;
    const outstandingPayments = Math.max(0, Number(invRow?.total_invoiced || 0) - totalRevenue);

    const leadPipeline = await db.query(
      `SELECT ls.name, ls.color, COUNT(l.id) AS count, COALESCE(SUM(l.estimated_value), 0) AS value
       FROM lead_statuses ls
       LEFT JOIN leads l ON l.status_id = ls.id AND l.deleted_at IS NULL
       GROUP BY ls.id, ls.name, ls.color, ls.position
       ORDER BY ls.position ASC`
    );

    const recentProjects = await db.query(
      `SELECT p.id, p.project_code, p.name, p.status, p.progress, p.deadline, p.planned_budget,
              c.company_name AS client_company,
              COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.project_id = p.id AND e.deleted_at IS NULL), 0) AS actual_expenses
       FROM projects p
       JOIN users c ON c.id = p.client_id
       WHERE p.deleted_at IS NULL
       ORDER BY p.created_at DESC LIMIT 6`
    );

    const upcomingDeadlines = await db.query(
      `SELECT t.id, t.title, t.due_date, t.status, t.priority, p.name AS project_name, u.name AS assigned_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN users u ON u.id = t.assigned_to
       WHERE t.deleted_at IS NULL AND t.status != 'Completed' AND t.due_date IS NOT NULL
       ORDER BY t.due_date ASC LIMIT 8`
    );

    const recentActivities = await db.query(
      `SELECT a.*, u.name AS user_name
       FROM activity_logs a
       LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC LIMIT 10`
    );

    const employeeWorkload = await db.query(
      `SELECT u.id, u.name, u.designation,
              COUNT(t.id) AS total_tasks,
              SUM(CASE WHEN t.status = 'Completed' THEN 1 ELSE 0 END) AS completed_tasks,
              SUM(CASE WHEN t.status != 'Completed' THEN 1 ELSE 0 END) AS pending_tasks
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN tasks t ON t.assigned_to = u.id AND t.deleted_at IS NULL
       WHERE r.slug IN ('manager', 'employee') AND u.deleted_at IS NULL AND u.is_active = 1
       GROUP BY u.id, u.name, u.designation`
    );

    res.json({
      role,
      kpis: {
        totalLeads: Number(leadStats?.total_leads || 0),
        newLeads: Number(leadStats?.new_leads || 0),
        convertedLeads: Number(leadStats?.converted_leads || 0),
        activeProjects: Number(projStats?.active_projects || 0),
        completedProjects: Number(projStats?.completed_projects || 0),
        totalEmployees: Number(empStats?.total_employees || 0),
        totalRevenue,
        totalExpenses,
        netProfit,
        outstandingPayments,
      },
      leadPipeline,
      recentProjects,
      upcomingDeadlines,
      recentActivities,
      employeeWorkload,
    });
  } catch (err) {
    next(err);
  }
});

// Global Search (Section 12)
router.get('/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ leads: [], projects: [], tasks: [] });
    const like = `%${q}%`;

    const isClient = req.user.role_slug === 'client';
    const leads = isClient
      ? []
      : await db.query(
          'SELECT id, lead_code, name, company_name FROM leads WHERE deleted_at IS NULL AND (LOWER(name) LIKE LOWER(?) OR LOWER(company_name) LIKE LOWER(?)) LIMIT 5',
          [like, like]
        );

    const projects = await db.query(
      `SELECT id, project_code, name, status FROM projects
       WHERE deleted_at IS NULL ${isClient ? 'AND client_id = ? AND client_visible = 1' : ''}
         AND (LOWER(name) LIKE LOWER(?) OR LOWER(project_code) LIKE LOWER(?))
       LIMIT 5`,
      isClient ? [req.user.id, like, like] : [like, like]
    );

    const tasks = await db.query(
      `SELECT t.id, t.task_code, t.title, t.project_id, p.name AS project_name
       FROM tasks t JOIN projects p ON p.id = t.project_id
       WHERE t.deleted_at IS NULL ${isClient ? 'AND p.client_id = ? AND p.client_visible = 1' : ''}
         AND (LOWER(t.title) LIKE LOWER(?) OR LOWER(t.task_code) LIKE LOWER(?))
       LIMIT 5`,
      isClient ? [req.user.id, like, like] : [like, like]
    );

    res.json({ leads, projects, tasks });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
