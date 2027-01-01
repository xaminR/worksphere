const express = require('express');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const { z } = require('zod');
const db = require('../db');
const { authenticate, requireRole, requirePermission } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { generateCode, logActivity, checkBudgetThresholds } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

const BUDGET_CATEGORIES = [
  'Employee / Labor Cost',
  'Software and Tools',
  'Marketing',
  'Hosting and Infrastructure',
  'Third-Party Services',
  'Other Expenses',
];

// Financial Overview (FR-034, FR-035, BR-013)
router.get('/overview', requirePermission('finance.view'), async (req, res, next) => {
  try {
    const revRow = await db.queryOne('SELECT COALESCE(SUM(amount), 0) AS total_revenue FROM payments');
    const expRow = await db.queryOne("SELECT COALESCE(SUM(amount), 0) AS total_expenses FROM expenses WHERE deleted_at IS NULL AND approval_status != 'Rejected'");
    const invRow = await db.queryOne('SELECT COALESCE(SUM(amount), 0) AS total_invoiced FROM invoices');
    const projValRow = await db.queryOne('SELECT COALESCE(SUM(agreed_revenue), 0) AS total_project_value FROM projects WHERE deleted_at IS NULL');

    const totalRevenue = Number(revRow?.total_revenue || 0);
    const totalExpenses = Number(expRow?.total_expenses || 0);
    const totalInvoiced = Number(invRow?.total_invoiced || 0);
    const netProfit = totalRevenue - totalExpenses;
    const outstandingPayments = Math.max(0, totalInvoiced - totalRevenue);

    // Monthly series (SQLite + MySQL compatible using substr(date, 1, 7))
    const monthlyPayments = await db.query(
      `SELECT substr(payment_date, 1, 7) AS month, SUM(amount) AS revenue
       FROM payments GROUP BY substr(payment_date, 1, 7) ORDER BY month ASC`
    );
    const monthlyExpenses = await db.query(
      `SELECT substr(expense_date, 1, 7) AS month, SUM(amount) AS expenses
       FROM expenses WHERE deleted_at IS NULL AND approval_status != 'Rejected'
       GROUP BY substr(expense_date, 1, 7) ORDER BY month ASC`
    );

    const monthMap = {};
    for (const m of monthlyPayments) {
      monthMap[m.month] = { month: m.month, revenue: Number(m.revenue), expenses: 0 };
    }
    for (const m of monthlyExpenses) {
      if (!monthMap[m.month]) monthMap[m.month] = { month: m.month, revenue: 0, expenses: 0 };
      monthMap[m.month].expenses = Number(m.expenses);
    }
    const monthlyChart = Object.values(monthMap)
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((item) => ({ ...item, profit: item.revenue - item.expenses }));

    const revenueByProject = await db.query(
      `SELECT p.id, p.name, p.agreed_revenue,
              COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.project_id = p.id), 0) AS received,
              COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.project_id = p.id AND e.deleted_at IS NULL AND e.approval_status != 'Rejected'), 0) AS expenses
       FROM projects p WHERE p.deleted_at IS NULL ORDER BY received DESC`
    );

    const revenueByClient = await db.query(
      `SELECT u.id, u.name, u.company_name,
              COALESCE(SUM(pay.amount), 0) AS received
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN invoices inv ON inv.client_id = u.id
       LEFT JOIN payments pay ON pay.invoice_id = inv.id
       WHERE r.slug = 'client' AND u.deleted_at IS NULL
       GROUP BY u.id, u.name, u.company_name
       ORDER BY received DESC`
    );

    res.json({
      summary: {
        totalRevenue,
        totalExpenses,
        netProfit,
        outstandingPayments,
        totalInvoiced,
        totalProjectValue: Number(projValRow?.total_project_value || 0),
      },
      monthlyChart,
      revenueByProject,
      revenueByClient,
    });
  } catch (err) {
    next(err);
  }
});

// List all budgets & expenses
router.get('/budgets', requirePermission('finance.view'), async (req, res, next) => {
  try {
    const projects = await db.query(
      `SELECT p.id, p.project_code, p.name, p.planned_budget, p.status,
              COALESCE((SELECT SUM(pb.planned_amount) FROM project_budgets pb WHERE pb.project_id = p.id), 0) AS allocated_budget,
              COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.project_id = p.id AND e.deleted_at IS NULL AND e.approval_status != 'Rejected'), 0) AS actual_expenses
       FROM projects p WHERE p.deleted_at IS NULL ORDER BY p.created_at DESC`
    );

    const budgets = projects.map((p) => {
      const planned = Number(p.allocated_budget) || Number(p.planned_budget) || 0;
      const actual = Number(p.actual_expenses) || 0;
      const remaining = planned - actual;
      const utilizationPct = planned > 0 ? Math.round((actual / planned) * 10000) / 100 : 0;
      return {
        ...p,
        planned_budget: planned,
        actual_expenses: actual,
        remaining_budget: remaining,
        utilization_pct: utilizationPct,
        is_overrun: actual > planned && planned > 0,
      };
    });

    res.json({ budgets, categories: BUDGET_CATEGORIES });
  } catch (err) {
    next(err);
  }
});

router.get('/projects/:id/budget', requirePermission('finance.view'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    const items = await db.query('SELECT * FROM project_budgets WHERE project_id = ?', [projectId]);
    const expenses = await db.query(
      `SELECT e.*, u.name AS paid_by_name
       FROM expenses e LEFT JOIN users u ON u.id = e.paid_by
       WHERE e.project_id = ? AND e.deleted_at IS NULL ORDER BY e.expense_date DESC`,
      [projectId]
    );
    res.json({ items, expenses, categories: BUDGET_CATEGORIES });
  } catch (err) {
    next(err);
  }
});

router.put('/projects/:id/budget', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    const { items } = req.body; // [{ category, planned_amount, notes }]
    if (!Array.isArray(items)) return res.status(400).json({ error: 'items array required' });

    let totalPlanned = 0;
    await db.transaction(async (tx) => {
      for (const item of items) {
        const amt = Number(item.planned_amount || 0);
        totalPlanned += amt;
        const existing = await tx.queryOne(
          'SELECT id FROM project_budgets WHERE project_id = ? AND category = ?',
          [projectId, item.category]
        );
        if (existing) {
          await tx.execute(
            'UPDATE project_budgets SET planned_amount = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [amt, item.notes || null, existing.id]
          );
        } else {
          await tx.execute(
            'INSERT INTO project_budgets (project_id, category, planned_amount, notes) VALUES (?, ?, ?, ?)',
            [projectId, item.category, amt, item.notes || null]
          );
        }
      }
      await tx.execute('UPDATE projects SET planned_budget = ? WHERE id = ?', [totalPlanned, projectId]);
    });

    await checkBudgetThresholds(projectId);
    res.json({ message: 'Project budget saved', totalPlanned });
  } catch (err) {
    next(err);
  }
});

// Expenses CRUD (BR-007: must reference valid project)
router.get('/expenses', requirePermission('finance.view'), async (req, res, next) => {
  try {
    const { project_id, category } = req.query;
    const where = ['e.deleted_at IS NULL'];
    const params = [];
    if (project_id) { where.push('e.project_id = ?'); params.push(Number(project_id)); }
    if (category) { where.push('e.category = ?'); params.push(category); }

    const expenses = await db.query(
      `SELECT e.*, p.name AS project_name, p.project_code, u.name AS paid_by_name
       FROM expenses e
       JOIN projects p ON p.id = e.project_id
       LEFT JOIN users u ON u.id = e.paid_by
       WHERE ${where.join(' AND ')}
       ORDER BY e.expense_date DESC, e.created_at DESC`,
      params
    );
    res.json({ expenses });
  } catch (err) {
    next(err);
  }
});

router.post('/projects/:id/expenses', requireRole('super_admin', 'manager'), upload.single('receipt'), async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    const project = await db.queryOne('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL', [projectId]);
    if (!project) return res.status(400).json({ error: 'Valid project reference is required (BR-007)' });

    const schema = z.object({
      category: z.string().min(2),
      description: z.string().min(2),
      amount: z.coerce.number().positive(),
      expense_date: z.string().min(4),
      approval_status: z.enum(['Pending', 'Approved', 'Rejected']).default('Approved'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid expense data' });
    }

    const d = parsed.data;
    const expenseCode = generateCode('EXP');
    const receiptUrl = req.file ? `/uploads/${req.file.filename}` : null;

    const resInsert = await db.execute(
      `INSERT INTO expenses (expense_code, project_id, category, description, amount, expense_date, paid_by, receipt_url, approval_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [expenseCode, projectId, d.category, d.description, d.amount, d.expense_date, req.user.id, receiptUrl, d.approval_status]
    );

    await checkBudgetThresholds(projectId);
    await logActivity({
      userId: req.user.id,
      module: 'Finance',
      entityType: 'expense',
      entityId: resInsert.insertId,
      action: 'CREATE_EXPENSE',
      details: `Recorded ${d.amount} expense (${d.category}) for project #${projectId}`,
      ipAddress: req.ip,
    });

    const expense = await db.queryOne('SELECT * FROM expenses WHERE id = ?', [resInsert.insertId]);
    res.status(201).json({ expense });
  } catch (err) {
    next(err);
  }
});

// Invoices & Payments
router.get('/invoices', async (req, res, next) => {
  try {
    const where = ['1=1'];
    const params = [];

    if (req.user.role_slug === 'client') {
      const settings = await db.queryOne('SELECT client_invoices_enabled FROM company_settings LIMIT 1');
      if (!settings?.client_invoices_enabled) {
        return res.json({ invoices: [], payments: [] });
      }
      where.push('i.client_id = ?');
      params.push(req.user.id);
    } else if (!['super_admin', 'manager'].includes(req.user.role_slug)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const invoices = await db.query(
      `SELECT i.*, p.name AS project_name, c.name AS client_name, c.company_name AS client_company,
              COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.invoice_id = i.id), 0) AS paid_amount
       FROM invoices i
       JOIN projects p ON p.id = i.project_id
       JOIN users c ON c.id = i.client_id
       WHERE ${where.join(' AND ')}
       ORDER BY i.issue_date DESC`,
      params
    );

    const payments = await db.query(
      `SELECT pay.*, i.invoice_number, p.name AS project_name
       FROM payments pay
       JOIN invoices i ON i.id = pay.invoice_id
       JOIN projects p ON p.id = pay.project_id
       ${req.user.role_slug === 'client' ? 'WHERE i.client_id = ?' : ''}
       ORDER BY pay.payment_date DESC`,
      req.user.role_slug === 'client' ? [req.user.id] : []
    );

    res.json({ invoices, payments });
  } catch (err) {
    next(err);
  }
});

router.post('/invoices', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const schema = z.object({
      project_id: z.coerce.number().int().positive(),
      amount: z.coerce.number().positive(),
      issue_date: z.string().min(4),
      due_date: z.string().min(4),
      notes: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid invoice data' });
    }

    const d = parsed.data;
    const project = await db.queryOne('SELECT client_id FROM projects WHERE id = ? AND deleted_at IS NULL', [d.project_id]);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const invoiceNumber = generateCode('INV');
    const resInsert = await db.execute(
      `INSERT INTO invoices (invoice_number, project_id, client_id, amount, issue_date, due_date, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, 'Sent', ?)`,
      [invoiceNumber, d.project_id, project.client_id, d.amount, d.issue_date, d.due_date, d.notes || null]
    );

    const invoice = await db.queryOne('SELECT * FROM invoices WHERE id = ?', [resInsert.insertId]);
    res.status(201).json({ invoice });
  } catch (err) {
    next(err);
  }
});

router.post('/payments', requireRole('super_admin', 'manager'), async (req, res, next) => {
  try {
    const schema = z.object({
      invoice_id: z.coerce.number().int().positive(),
      amount: z.coerce.number().positive(),
      payment_date: z.string().min(4),
      method: z.string().default('Bank Transfer'),
      reference_no: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid payment data' });
    }

    const d = parsed.data;
    const invoice = await db.queryOne('SELECT * FROM invoices WHERE id = ?', [d.invoice_id]);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });

    const paymentId = await db.transaction(async (tx) => {
      const pRes = await tx.execute(
        'INSERT INTO payments (invoice_id, project_id, amount, payment_date, method, reference_no, notes) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [d.invoice_id, invoice.project_id, d.amount, d.payment_date, d.method, d.reference_no || null, d.notes || null]
      );

      const paidRow = await tx.queryOne('SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE invoice_id = ?', [d.invoice_id]);
      const totalPaid = Number(paidRow?.total_paid || 0);
      const nextStatus = totalPaid >= Number(invoice.amount) ? 'Paid' : totalPaid > 0 ? 'Partially Paid' : invoice.status;
      await tx.execute('UPDATE invoices SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [nextStatus, d.invoice_id]);

      return pRes.insertId;
    });

    await logActivity({
      userId: req.user.id,
      module: 'Finance',
      entityType: 'payment',
      entityId: paymentId,
      action: 'RECORD_PAYMENT',
      details: `Recorded payment of ${d.amount} for invoice ${invoice.invoice_number}`,
      ipAddress: req.ip,
    });

    const payment = await db.queryOne('SELECT * FROM payments WHERE id = ?', [paymentId]);
    res.status(201).json({ payment });
  } catch (err) {
    next(err);
  }
});

// Export financial & business reports in CSV, XLSX, or PDF (FR-047, FR-048)
router.get('/reports/export', requirePermission('reports.view'), async (req, res, next) => {
  try {
    const { type = 'profit-loss', format = 'xlsx' } = req.query;

    const projects = await db.query(
      `SELECT p.project_code, p.name, p.status, p.planned_budget, p.agreed_revenue,
              COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.project_id = p.id), 0) AS received_revenue,
              COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.project_id = p.id AND e.deleted_at IS NULL AND e.approval_status != 'Rejected'), 0) AS total_expenses
       FROM projects p WHERE p.deleted_at IS NULL ORDER BY p.created_at DESC`
    );

    const rows = projects.map((p) => {
      const rev = Number(p.received_revenue);
      const exp = Number(p.total_expenses);
      return {
        project_code: p.project_code,
        name: p.name,
        status: p.status,
        planned_budget: Number(p.planned_budget),
        agreed_revenue: Number(p.agreed_revenue),
        received_revenue: rev,
        total_expenses: exp,
        net_profit: rev - exp,
      };
    });

    if (String(format).toLowerCase() === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="worksphere-${type}-report.pdf"`);
      const doc = new PDFDocument({ margin: 40 });
      doc.pipe(res);
      doc.fontSize(18).text('WorkSphere Financial & Profit/Loss Report', { align: 'left' });
      doc.fontSize(10).fillColor('#666').text(`Generated: ${new Date().toISOString().slice(0, 10)}`);
      doc.moveDown();

      rows.forEach((r) => {
        doc
          .fontSize(11)
          .fillColor('#111')
          .text(`${r.project_code} - ${r.name} (${r.status})`)
          .fontSize(9)
          .fillColor('#444')
          .text(
            `Budget: $${r.planned_budget.toFixed(2)} | Revenue: $${r.received_revenue.toFixed(2)} | Expenses: $${r.total_expenses.toFixed(2)} | Net Profit: $${r.net_profit.toFixed(2)}`
          )
          .moveDown(0.6);
      });
      doc.end();
      return;
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Financial Report');
    sheet.columns = [
      { header: 'Project Code', key: 'project_code', width: 15 },
      { header: 'Project Name', key: 'name', width: 28 },
      { header: 'Status', key: 'status', width: 15 },
      { header: 'Planned Budget', key: 'planned_budget', width: 16 },
      { header: 'Agreed Revenue', key: 'agreed_revenue', width: 16 },
      { header: 'Received Revenue', key: 'received_revenue', width: 18 },
      { header: 'Total Expenses', key: 'total_expenses', width: 16 },
      { header: 'Net Profit', key: 'net_profit', width: 16 },
    ];
    rows.forEach((r) => sheet.addRow(r));

    if (String(format).toLowerCase() === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="worksphere-${type}-report.csv"`);
      await workbook.csv.write(res);
      return res.end();
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="worksphere-${type}-report.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
