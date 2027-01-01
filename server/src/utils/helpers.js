const db = require('../db');

function generateCode(prefix) {
  const rand = Math.floor(1000 + Math.random() * 9000);
  const ts = String(Date.now()).slice(-4);
  return `${prefix}-${ts}${rand}`;
}

async function logActivity({ userId = null, module, entityType = null, entityId = null, action, details = null, ipAddress = null }) {
  try {
    await db.execute(
      'INSERT INTO activity_logs (user_id, module, entity_type, entity_id, action, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, module, entityType, entityId, action, details, ipAddress]
    );
  } catch (err) {
    console.error('Failed to log activity:', err.message);
  }
}

async function createNotification({ userId, type, title, message, link = null }) {
  if (!userId) return null;
  const res = await db.execute(
    'INSERT INTO notifications (user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?)',
    [userId, type, title, message, link]
  );
  return res.insertId;
}

/**
 * BR-015: Project progress = completed tasks / total active tasks * 100
 * Respects manual_progress_override unless forceRecalc is true.
 */
async function recalculateProjectProgress(projectId) {
  const project = await db.queryOne('SELECT id, manual_progress_override FROM projects WHERE id = ? AND deleted_at IS NULL', [projectId]);
  if (!project || project.manual_progress_override) return null;

  const stats = await db.queryOne(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed
     FROM tasks
     WHERE project_id = ? AND deleted_at IS NULL`,
    [projectId]
  );

  const total = Number(stats?.total || 0);
  const completed = Number(stats?.completed || 0);
  const progress = total === 0 ? 0 : Math.round((completed / total) * 10000) / 100;

  await db.execute("UPDATE projects SET progress = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [progress, projectId]);
  return progress;
}

/**
 * FR-032: Budget alerts at 75%, 90%, and >100% consumption
 */
async function checkBudgetThresholds(projectId) {
  const project = await db.queryOne(
    'SELECT id, name, manager_id, planned_budget FROM projects WHERE id = ? AND deleted_at IS NULL',
    [projectId]
  );
  if (!project) return;

  const budgetSum = await db.queryOne(
    'SELECT COALESCE(SUM(planned_amount), 0) AS planned FROM project_budgets WHERE project_id = ?',
    [projectId]
  );
  const planned = Number(budgetSum?.planned || 0) || Number(project.planned_budget || 0);
  if (planned <= 0) return;

  const expSum = await db.queryOne(
    "SELECT COALESCE(SUM(amount), 0) AS actual FROM expenses WHERE project_id = ? AND deleted_at IS NULL AND approval_status != 'Rejected'",
    [projectId]
  );
  const actual = Number(expSum?.actual || 0);
  const pct = (actual / planned) * 100;

  let threshold = null;
  if (pct > 100) threshold = 'exceeded';
  else if (pct >= 90) threshold = '90%';
  else if (pct >= 75) threshold = '75%';

  if (threshold && project.manager_id) {
    const title =
      threshold === 'exceeded'
        ? `Budget Exceeded: ${project.name}`
        : `Budget Alert (${threshold}): ${project.name}`;
    await createNotification({
      userId: project.manager_id,
      type: 'budget_alert',
      title,
      message: `Project "${project.name}" has consumed ${pct.toFixed(1)}% of its planned budget ($${actual.toFixed(2)} / $${planned.toFixed(2)}).`,
      link: `/projects/${projectId}`,
    });
  }
}

module.exports = {
  generateCode,
  logActivity,
  createNotification,
  recalculateProjectProgress,
  checkBudgetThresholds,
};
