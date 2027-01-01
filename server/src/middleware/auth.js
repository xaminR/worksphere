const jwt = require('jsonwebtoken');
const config = require('../config/env');
const db = require('../db');

async function loadUserContext(userId) {
  const user = await db.queryOne(
    `SELECT u.id, u.name, u.email, u.phone, u.designation, u.department, u.company_name,
            u.avatar_url, u.is_active, u.role_id, r.name AS role_name, r.slug AS role_slug
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.id = ? AND u.deleted_at IS NULL`,
    [userId]
  );
  if (!user || !user.is_active) return null;

  const permRows = await db.query(
    `SELECT p.code
     FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id
     WHERE rp.role_id = ?`,
    [user.role_id]
  );
  user.permissions = permRows.map((p) => p.code);
  return user;
}

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const payload = jwt.verify(token, config.jwt.secret);
    const user = await loadUserContext(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or deactivated account' });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRole(...allowedSlugs) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role_slug === 'super_admin' || allowedSlugs.includes(req.user.role_slug)) {
      return next();
    }
    return res.status(403).json({ error: 'Insufficient role privileges' });
  };
}

function requirePermission(...codes) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role_slug === 'super_admin') return next();
    const hasAll = codes.every((c) => req.user.permissions.includes(c));
    if (!hasAll) {
      return res.status(403).json({ error: 'Permission denied' });
    }
    return next();
  };
}

async function canAccessProject(user, projectId) {
  if (['super_admin', 'manager'].includes(user.role_slug)) return true;

  const project = await db.queryOne(
    'SELECT id, client_id, manager_id, client_visible FROM projects WHERE id = ? AND deleted_at IS NULL',
    [projectId]
  );
  if (!project) return false;

  if (user.role_slug === 'client') {
    return Number(project.client_id) === Number(user.id) && Boolean(project.client_visible);
  }

  if (Number(project.manager_id) === Number(user.id)) return true;

  const member = await db.queryOne(
    'SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?',
    [projectId, user.id]
  );
  return Boolean(member);
}

module.exports = {
  loadUserContext,
  authenticate,
  requireRole,
  requirePermission,
  canAccessProject,
};
