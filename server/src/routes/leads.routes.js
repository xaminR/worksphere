const express = require('express');
const bcrypt = require('bcrypt');
const XLSX = require('xlsx');
const ExcelJS = require('exceljs');
const { z } = require('zod');
const db = require('../db');
const { authenticate, requirePermission } = require('../middleware/auth');
const { memoryUpload } = require('../middleware/upload');
const { generateCode, logActivity, createNotification } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

// Get lead pipeline statuses
router.get('/statuses', requirePermission('leads.view'), async (req, res, next) => {
  try {
    const statuses = await db.query('SELECT * FROM lead_statuses ORDER BY position ASC');
    res.json({ statuses });
  } catch (err) {
    next(err);
  }
});

// List leads with search & filters
router.get('/', requirePermission('leads.view'), async (req, res, next) => {
  try {
    const { search, status_id, source, assigned_to, priority, date_from, date_to } = req.query;
    const where = ['l.deleted_at IS NULL'];
    const params = [];

    if (req.user.role_slug === 'employee' && !req.user.permissions.includes('leads.manage')) {
      where.push('l.assigned_to = ?');
      params.push(req.user.id);
    }

    if (status_id) {
      where.push('l.status_id = ?');
      params.push(Number(status_id));
    }
    if (source) {
      where.push('l.source = ?');
      params.push(source);
    }
    if (assigned_to) {
      where.push('l.assigned_to = ?');
      params.push(Number(assigned_to));
    }
    if (priority) {
      where.push('l.priority = ?');
      params.push(priority);
    }
    if (date_from) {
      where.push('date(l.created_at) >= date(?)');
      params.push(date_from);
    }
    if (date_to) {
      where.push('date(l.created_at) <= date(?)');
      params.push(date_to);
    }
    if (search) {
      where.push('(LOWER(l.name) LIKE LOWER(?) OR LOWER(l.company_name) LIKE LOWER(?) OR LOWER(l.email) LIKE LOWER(?) OR LOWER(l.lead_code) LIKE LOWER(?))');
      const s = `%${search}%`;
      params.push(s, s, s, s);
    }

    const leads = await db.query(
      `SELECT l.*,
              ls.name AS status_name, ls.slug AS status_slug, ls.color AS status_color,
              u.name AS assigned_name, u.email AS assigned_email
       FROM leads l
       JOIN lead_statuses ls ON ls.id = l.status_id
       LEFT JOIN users u ON u.id = l.assigned_to
       WHERE ${where.join(' AND ')}
       ORDER BY l.created_at DESC`,
      params
    );

    res.json({ leads });
  } catch (err) {
    next(err);
  }
});

// Export leads as CSV or XLSX (FR-011)
router.get('/export', requirePermission('leads.view'), async (req, res, next) => {
  try {
    const { format = 'xlsx', status_id, assigned_to, source, ids } = req.query;
    const where = ['l.deleted_at IS NULL'];
    const params = [];

    if (status_id) { where.push('l.status_id = ?'); params.push(Number(status_id)); }
    if (assigned_to) { where.push('l.assigned_to = ?'); params.push(Number(assigned_to)); }
    if (source) { where.push('l.source = ?'); params.push(source); }
    if (ids) {
      const idList = String(ids).split(',').map((n) => Number(n)).filter(Boolean);
      if (idList.length) {
        where.push(`l.id IN (${idList.map(() => '?').join(',')})`);
        params.push(...idList);
      }
    }

    const rows = await db.query(
      `SELECT l.lead_code, l.name, l.company_name, l.email, l.phone, l.website, l.industry,
              l.source, l.service_interested, l.estimated_value, l.priority,
              ls.name AS status, u.name AS assigned_to, l.next_followup_date, l.created_at
       FROM leads l
       JOIN lead_statuses ls ON ls.id = l.status_id
       LEFT JOIN users u ON u.id = l.assigned_to
       WHERE ${where.join(' AND ')}
       ORDER BY l.created_at DESC`,
      params
    );

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Leads');
    sheet.columns = [
      { header: 'Lead ID', key: 'lead_code', width: 15 },
      { header: 'Name', key: 'name', width: 22 },
      { header: 'Company', key: 'company_name', width: 22 },
      { header: 'Email', key: 'email', width: 26 },
      { header: 'Phone', key: 'phone', width: 18 },
      { header: 'Website', key: 'website', width: 24 },
      { header: 'Industry', key: 'industry', width: 18 },
      { header: 'Source', key: 'source', width: 18 },
      { header: 'Service Interested', key: 'service_interested', width: 24 },
      { header: 'Estimated Value', key: 'estimated_value', width: 16 },
      { header: 'Status', key: 'status', width: 18 },
      { header: 'Priority', key: 'priority', width: 12 },
      { header: 'Assigned To', key: 'assigned_to', width: 20 },
      { header: 'Next Follow-up', key: 'next_followup_date', width: 16 },
    ];
    rows.forEach((r) => sheet.addRow(r));

    if (String(format).toLowerCase() === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="worksphere-leads.csv"');
      await workbook.csv.write(res);
      return res.end();
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="worksphere-leads.xlsx"');
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    next(err);
  }
});

// Preview & validate CSV/XLSX/XLS import (FR-010)
router.post('/import/preview', requirePermission('leads.manage'), memoryUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a CSV, XLSX, or XLS file' });
    }
    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
    const headers = rows.length ? Object.keys(rows[0]) : [];
    res.json({ headers, preview: rows.slice(0, 50), totalRows: rows.length });
  } catch (err) {
    next(err);
  }
});

// Confirm & execute CSV/XLSX/XLS import with mapping & duplicate detection (FR-010, NFR-015)
router.post('/import', requirePermission('leads.manage'), memoryUpload.single('file'), async (req, res, next) => {
  try {
    let rows = [];
    let mapping = {};

    if (req.file) {
      const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
      if (req.body.mapping) {
        mapping = typeof req.body.mapping === 'string' ? JSON.parse(req.body.mapping) : req.body.mapping;
      }
    } else if (Array.isArray(req.body.rows)) {
      rows = req.body.rows;
      mapping = req.body.mapping || {};
    } else {
      return res.status(400).json({ error: 'File or rows payload required' });
    }

    const defaultStatus = await db.queryOne('SELECT id FROM lead_statuses ORDER BY position ASC LIMIT 1');
    const existingEmailsRows = await db.query('SELECT LOWER(email) AS email FROM leads WHERE email IS NOT NULL AND deleted_at IS NULL');
    const existingEmails = new Set(existingEmailsRows.map((e) => e.email));

    const imported = [];
    const errors = [];

    const pick = (row, field, aliases) => {
      if (mapping[field] && row[mapping[field]] !== undefined) return String(row[mapping[field]]).trim();
      for (const a of aliases) {
        if (row[a] !== undefined && String(row[a]).trim() !== '') return String(row[a]).trim();
      }
      return '';
    };

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const rowNum = i + 2;
      const name = pick(r, 'name', ['Name', 'name', 'Full Name', 'Contact Name']);
      const email = pick(r, 'email', ['Email', 'email', 'Email Address']);
      const company = pick(r, 'company_name', ['Company', 'Company Name', 'company_name', 'company']);
      const phone = pick(r, 'phone', ['Phone', 'Phone Number', 'phone']);
      const source = pick(r, 'source', ['Source', 'source', 'Lead Source']) || 'Import';
      const service = pick(r, 'service_interested', ['Service', 'Service Interested In', 'service_interested']);
      const valStr = pick(r, 'estimated_value', ['Estimated Value', 'Deal Value', 'estimated_value', 'Value']);
      const estimatedValue = Number(valStr.replace(/[^0-9.-]/g, '')) || 0;

      if (!name) {
        errors.push({ row: rowNum, error: 'Missing required field: Name' });
        continue;
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push({ row: rowNum, error: `Invalid email format: ${email}` });
        continue;
      }
      if (email && existingEmails.has(email.toLowerCase())) {
        errors.push({ row: rowNum, error: `Duplicate lead email: ${email}` });
        continue;
      }

      const leadCode = generateCode('LD');
      const resInsert = await db.execute(
        `INSERT INTO leads (lead_code, name, company_name, email, phone, source, service_interested, estimated_value, status_id, priority, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Medium', ?)`,
        [leadCode, name, company || null, email || null, phone || null, source, service || null, estimatedValue, defaultStatus.id, req.user.id]
      );
      if (email) existingEmails.add(email.toLowerCase());
      imported.push(resInsert.insertId);
    }

    await logActivity({
      userId: req.user.id,
      module: 'CRM',
      entityType: 'lead_import',
      action: 'IMPORT_LEADS',
      details: `Imported ${imported.length} leads, ${errors.length} failed`,
      ipAddress: req.ip,
    });

    res.json({
      successCount: imported.length,
      failedCount: errors.length,
      errors,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requirePermission('leads.view'), async (req, res, next) => {
  try {
    const leadId = Number(req.params.id);
    const lead = await db.queryOne(
      `SELECT l.*, ls.name AS status_name, ls.color AS status_color, u.name AS assigned_name
       FROM leads l
       JOIN lead_statuses ls ON ls.id = l.status_id
       LEFT JOIN users u ON u.id = l.assigned_to
       WHERE l.id = ? AND l.deleted_at IS NULL`,
      [leadId]
    );
    if (!lead) return res.status(404).json({ error: 'Lead not found' });

    const activities = await db.query(
      `SELECT la.*, u.name AS user_name
       FROM lead_activities la
       LEFT JOIN users u ON u.id = la.user_id
       WHERE la.lead_id = ?
       ORDER BY la.created_at DESC`,
      [leadId]
    );
    res.json({ lead, activities });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('leads.manage'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      company_name: z.string().optional().nullable(),
      email: z.string().email().optional().or(z.literal('')).nullable(),
      phone: z.string().optional().nullable(),
      website: z.string().optional().nullable(),
      industry: z.string().optional().nullable(),
      source: z.string().optional().nullable(),
      service_interested: z.string().optional().nullable(),
      estimated_value: z.coerce.number().min(0).default(0),
      assigned_to: z.coerce.number().int().optional().nullable(),
      status_id: z.coerce.number().int().optional(),
      priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
      notes: z.string().optional().nullable(),
      next_followup_date: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid lead data' });
    }

    const d = parsed.data;
    let statusId = d.status_id;
    if (!statusId) {
      const def = await db.queryOne('SELECT id FROM lead_statuses ORDER BY position ASC LIMIT 1');
      statusId = def.id;
    }

    const leadCode = generateCode('LD');
    const result = await db.execute(
      `INSERT INTO leads (lead_code, name, company_name, email, phone, website, industry, source, service_interested, estimated_value, assigned_to, status_id, priority, notes, next_followup_date, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        leadCode, d.name, d.company_name || null, d.email || null, d.phone || null,
        d.website || null, d.industry || null, d.source || null, d.service_interested || null,
        d.estimated_value, d.assigned_to || null, statusId, d.priority, d.notes || null,
        d.next_followup_date || null, req.user.id,
      ]
    );

    await db.execute(
      'INSERT INTO lead_activities (lead_id, user_id, activity_type, description) VALUES (?, ?, ?, ?)',
      [result.insertId, req.user.id, 'Created', `Lead ${d.name} created`]
    );

    if (d.assigned_to) {
      await createNotification({
        userId: d.assigned_to,
        type: 'lead_assigned',
        title: 'New Lead Assigned',
        message: `You have been assigned lead "${d.name}" (${d.company_name || 'N/A'}).`,
        link: `/leads`,
      });
    }

    const lead = await db.queryOne('SELECT * FROM leads WHERE id = ?', [result.insertId]);
    res.status(201).json({ lead });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requirePermission('leads.manage'), async (req, res, next) => {
  try {
    const leadId = Number(req.params.id);
    const d = req.body;
    await db.execute(
      `UPDATE leads SET
        name = COALESCE(?, name),
        company_name = ?,
        email = ?,
        phone = ?,
        website = ?,
        industry = ?,
        source = ?,
        service_interested = ?,
        estimated_value = COALESCE(?, estimated_value),
        priority = COALESCE(?, priority),
        notes = ?,
        next_followup_date = ?,
        updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND deleted_at IS NULL`,
      [
        d.name || null, d.company_name ?? null, d.email ?? null, d.phone ?? null,
        d.website ?? null, d.industry ?? null, d.source ?? null, d.service_interested ?? null,
        d.estimated_value ?? null, d.priority || null, d.notes ?? null, d.next_followup_date ?? null,
        leadId,
      ]
    );

    await db.execute(
      'INSERT INTO lead_activities (lead_id, user_id, activity_type, description) VALUES (?, ?, ?, ?)',
      [leadId, req.user.id, 'Updated', 'Lead details updated']
    );

    const lead = await db.queryOne('SELECT * FROM leads WHERE id = ?', [leadId]);
    res.json({ lead });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/assign', requirePermission('leads.assign'), async (req, res, next) => {
  try {
    const leadId = Number(req.params.id);
    const { assigned_to } = req.body;
    await db.execute('UPDATE leads SET assigned_to = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [assigned_to || null, leadId]);
    const assignee = assigned_to ? await db.queryOne('SELECT name FROM users WHERE id = ?', [assigned_to]) : null;
    await db.execute(
      'INSERT INTO lead_activities (lead_id, user_id, activity_type, description) VALUES (?, ?, ?, ?)',
      [leadId, req.user.id, 'Assignment', `Lead assigned to ${assignee ? assignee.name : 'Unassigned'}`]
    );
    if (assigned_to) {
      const lead = await db.queryOne('SELECT name FROM leads WHERE id = ?', [leadId]);
      await createNotification({
        userId: assigned_to,
        type: 'lead_assigned',
        title: 'Lead Reassigned',
        message: `Lead "${lead?.name}" was assigned to you.`,
        link: '/leads',
      });
    }
    res.json({ message: 'Lead assignment updated' });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', requirePermission('leads.view'), async (req, res, next) => {
  try {
    const leadId = Number(req.params.id);
    const { status_id } = req.body;
    const status = await db.queryOne('SELECT id, name FROM lead_statuses WHERE id = ?', [status_id]);
    if (!status) return res.status(400).json({ error: 'Invalid status_id' });

    await db.execute('UPDATE leads SET status_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status_id, leadId]);
    await db.execute(
      'INSERT INTO lead_activities (lead_id, user_id, activity_type, description) VALUES (?, ?, ?, ?)',
      [leadId, req.user.id, 'Status Change', `Moved lead to "${status.name}"`]
    );
    res.json({ message: 'Status updated', status });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/activities', requirePermission('leads.view'), async (req, res, next) => {
  try {
    const leadId = Number(req.params.id);
    const { activity_type = 'Note', description } = req.body;
    if (!description) return res.status(400).json({ error: 'Description is required' });
    const resInsert = await db.execute(
      'INSERT INTO lead_activities (lead_id, user_id, activity_type, description) VALUES (?, ?, ?, ?)',
      [leadId, req.user.id, activity_type, description]
    );
    res.status(201).json({ id: resInsert.insertId });
  } catch (err) {
    next(err);
  }
});

// Convert lead to client + project preserving lead history (BR-011)
router.post('/:id/convert', requirePermission('leads.manage'), async (req, res, next) => {
  try {
    const leadId = Number(req.params.id);
    const lead = await db.queryOne('SELECT * FROM leads WHERE id = ? AND deleted_at IS NULL', [leadId]);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });

    const { project_name, start_date, deadline, planned_budget = 0 } = req.body;
    const wonStatus = await db.queryOne('SELECT id FROM lead_statuses WHERE is_won = 1 LIMIT 1');
    const clientRole = await db.queryOne("SELECT id FROM roles WHERE slug = 'client'");

    const result = await db.transaction(async (tx) => {
      let clientId = lead.converted_client_id;
      if (!clientId) {
        const clientEmail = lead.email || `client.${lead.id}@worksphere-client.local`;
        const existingClient = await tx.queryOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [clientEmail]);
        if (existingClient) {
          clientId = existingClient.id;
        } else {
          const hash = await bcrypt.hash('Password123!', 10);
          const uRes = await tx.execute(
            'INSERT INTO users (role_id, name, email, password_hash, phone, company_name, designation) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [clientRole.id, lead.name, clientEmail, hash, lead.phone || null, lead.company_name || lead.name, 'Client']
          );
          clientId = uRes.insertId;
        }
      }

      const projectCode = generateCode('PRJ');
      const pName = project_name || `${lead.company_name || lead.name} - ${lead.service_interested || 'Project'}`;
      const pRes = await tx.execute(
        `INSERT INTO projects (project_code, name, client_id, lead_id, description, category, start_date, deadline, status, priority, manager_id, planned_budget, agreed_revenue)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Planning', ?, ?, ?, ?)`,
        [
          projectCode, pName, clientId, lead.id,
          lead.notes || `Converted from lead ${lead.lead_code}`,
          lead.service_interested || 'General',
          start_date || new Date().toISOString().slice(0, 10),
          deadline || null,
          lead.priority || 'Medium',
          req.user.id,
          Number(planned_budget) || 0,
          Number(lead.estimated_value) || 0,
        ]
      );
      const projectId = pRes.insertId;

      await tx.execute('INSERT INTO project_members (project_id, user_id, responsibility) VALUES (?, ?, ?)', [projectId, req.user.id, 'Project Manager']);
      await tx.execute('INSERT INTO chat_channels (project_id, name, channel_type) VALUES (?, ?, ?)', [projectId, `${pName} - Internal Team`, 'internal']);
      await tx.execute('INSERT INTO chat_channels (project_id, name, channel_type) VALUES (?, ?, ?)', [projectId, `${pName} - Client Channel`, 'client']);

      await tx.execute(
        'UPDATE leads SET status_id = COALESCE(?, status_id), converted_client_id = ?, converted_at = CURRENT_TIMESTAMP WHERE id = ?',
        [wonStatus?.id || null, clientId, lead.id]
      );
      await tx.execute(
        'INSERT INTO lead_activities (lead_id, user_id, activity_type, description) VALUES (?, ?, ?, ?)',
        [lead.id, req.user.id, 'Conversion', `Converted to project ${projectCode} (${pName})`]
      );

      return { clientId, projectId };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requirePermission('leads.manage'), async (req, res, next) => {
  try {
    const leadId = Number(req.params.id);
    await db.execute('UPDATE leads SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?', [leadId]);
    res.json({ message: 'Lead archived' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
