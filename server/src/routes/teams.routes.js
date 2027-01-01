const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { authenticate, requireRole, requirePermission } = require('../middleware/auth');
const { logActivity } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

router.get('/', requirePermission('teams.view'), async (req, res, next) => {
  try {
    const teams = await db.query(
      `SELECT t.*, u.name AS leader_name, u.email AS leader_email
       FROM teams t
       LEFT JOIN users u ON u.id = t.leader_id
       WHERE t.deleted_at IS NULL
       ORDER BY t.created_at DESC`
    );

    const enriched = await Promise.all(
      teams.map(async (team) => {
        const members = await db.query(
          `SELECT u.id, u.name, u.email, u.designation, u.department, u.avatar_url
           FROM team_members tm
           JOIN users u ON u.id = tm.user_id
           WHERE tm.team_id = ? AND u.deleted_at IS NULL`,
          [team.id]
        );
        const projects = await db.query(
          `SELECT id, project_code, name, status, progress
           FROM projects
           WHERE team_id = ? AND deleted_at IS NULL`,
          [team.id]
        );
        return { ...team, members, projects };
      })
    );

    res.json({ teams: enriched });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      description: z.string().optional().nullable(),
      department: z.string().optional().nullable(),
      leader_id: z.number().int().optional().nullable(),
      member_ids: z.array(z.number().int()).optional().default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid team data' });
    }

    const { name, description, department, leader_id, member_ids } = parsed.data;

    const teamId = await db.transaction(async (tx) => {
      const resTeam = await tx.execute(
        'INSERT INTO teams (name, description, department, leader_id) VALUES (?, ?, ?, ?)',
        [name, description || null, department || null, leader_id || null]
      );
      const id = resTeam.insertId;
      const uniqueMembers = new Set(member_ids);
      if (leader_id) uniqueMembers.add(leader_id);
      for (const uid of uniqueMembers) {
        await tx.execute('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [id, uid]);
      }
      return id;
    });

    await logActivity({
      userId: req.user.id,
      module: 'Teams',
      entityType: 'team',
      entityId: teamId,
      action: 'CREATE_TEAM',
      details: `Created team ${name}`,
      ipAddress: req.ip,
    });

    const team = await db.queryOne('SELECT * FROM teams WHERE id = ?', [teamId]);
    res.status(201).json({ team });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const teamId = Number(req.params.id);
    const { name, description, department, leader_id, member_ids } = req.body;

    await db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE teams SET
          name = COALESCE(?, name),
          description = ?,
          department = ?,
          leader_id = ?,
          updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND deleted_at IS NULL`,
        [name || null, description ?? null, department ?? null, leader_id || null, teamId]
      );
      if (Array.isArray(member_ids)) {
        await tx.execute('DELETE FROM team_members WHERE team_id = ?', [teamId]);
        const uniqueMembers = new Set(member_ids);
        if (leader_id) uniqueMembers.add(Number(leader_id));
        for (const uid of uniqueMembers) {
          await tx.execute('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [teamId, uid]);
        }
      }
    });

    res.json({ message: 'Team updated' });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const teamId = Number(req.params.id);
    await db.execute('UPDATE teams SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?', [teamId]);
    res.json({ message: 'Team deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
