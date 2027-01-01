const bcrypt = require('bcrypt');
const db = require('./index');

async function seedIfEmpty() {
  const existingRole = await db.queryOne('SELECT id FROM roles LIMIT 1');
  if (existingRole) {
    return false;
  }

  const passwordHash = await bcrypt.hash('Password123!', 10);

  // 1. Roles
  const roles = [
    { name: 'Super Admin', slug: 'super_admin', description: 'Full system access and configuration' },
    { name: 'Admin / Manager', slug: 'manager', description: 'Manages leads, employees, projects, budgets and reports' },
    { name: 'Team Member', slug: 'employee', description: 'Works on assigned projects and tasks' },
    { name: 'Client', slug: 'client', description: 'Accesses their own projects, communicates and tracks progress' },
  ];
  for (const r of roles) {
    await db.execute(
      'INSERT INTO roles (name, slug, description) VALUES (?, ?, ?)',
      [r.name, r.slug, r.description]
    );
  }

  const roleRows = await db.query('SELECT id, slug FROM roles');
  const roleMap = Object.fromEntries(roleRows.map((r) => [r.slug, r.id]));

  // 2. Permissions
  const permissions = [
    ['leads.view', 'CRM', 'View leads'],
    ['leads.manage', 'CRM', 'Create, edit, delete, import/export leads'],
    ['leads.assign', 'CRM', 'Assign leads to employees'],
    ['teams.view', 'Teams', 'View teams and employees'],
    ['teams.manage', 'Teams', 'Create and manage teams and employees'],
    ['projects.view', 'Projects', 'View projects'],
    ['projects.manage', 'Projects', 'Create, edit, archive projects and assign members'],
    ['tasks.view', 'Tasks', 'View tasks'],
    ['tasks.manage', 'Tasks', 'Create, assign, and schedule tasks'],
    ['tasks.update', 'Tasks', 'Update assigned task status, progress, and comments'],
    ['finance.view', 'Finance', 'View budgets, expenses, revenue, and P&L'],
    ['finance.manage', 'Finance', 'Manage budgets, expenses, invoices, and payments'],
    ['reports.view', 'Reports', 'Generate and export reports'],
    ['chat.internal', 'Communication', 'Access internal team project chat'],
    ['chat.client', 'Communication', 'Access client-visible project chat'],
    ['settings.manage', 'Administration', 'Manage company settings, roles, and audit logs'],
  ];
  for (const [code, module, description] of permissions) {
    await db.execute(
      'INSERT INTO permissions (code, module, description) VALUES (?, ?, ?)',
      [code, module, description]
    );
  }

  const permRows = await db.query('SELECT id, code FROM permissions');
  const permMap = Object.fromEntries(permRows.map((p) => [p.code, p.id]));

  const rolePerms = {
    super_admin: permissions.map((p) => p[0]),
    manager: [
      'leads.view', 'leads.manage', 'leads.assign',
      'teams.view', 'teams.manage',
      'projects.view', 'projects.manage',
      'tasks.view', 'tasks.manage', 'tasks.update',
      'finance.view', 'finance.manage', 'reports.view',
      'chat.internal', 'chat.client',
    ],
    employee: [
      'leads.view',
      'teams.view',
      'projects.view',
      'tasks.view', 'tasks.update',
      'chat.internal', 'chat.client',
    ],
    client: [
      'projects.view',
      'chat.client',
    ],
  };

  for (const [slug, codes] of Object.entries(rolePerms)) {
    for (const code of codes) {
      await db.execute(
        'INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)',
        [roleMap[slug], permMap[code]]
      );
    }
  }

  // 3. Company Settings
  await db.execute(
    'INSERT INTO company_settings (company_name, currency_code, currency_symbol, timezone, client_invoices_enabled) VALUES (?, ?, ?, ?, ?)',
    ['WorkSphere Agency', 'USD', '$', 'UTC', 1]
  );

  // 4. Users
  const users = [
    [roleMap.super_admin, 'Elena Vance', 'superadmin@worksphere.io', '+1-555-0100', 'Chief Operating Officer', 'Executive', 'WorkSphere Agency'],
    [roleMap.manager, 'Liam Mercer', 'manager@worksphere.io', '+1-555-0101', 'Project Director', 'Operations', 'WorkSphere Agency'],
    [roleMap.employee, 'Alex Rivera', 'alex@worksphere.io', '+1-555-0102', 'Senior Full-Stack Developer', 'Engineering', 'WorkSphere Agency'],
    [roleMap.employee, 'Priya Nair', 'priya@worksphere.io', '+1-555-0103', 'Lead UI/UX Designer', 'Design', 'WorkSphere Agency'],
    [roleMap.employee, 'Marcus Cole', 'marcus@worksphere.io', '+1-555-0104', 'Sales Executive', 'Sales', 'WorkSphere Agency'],
    [roleMap.client, 'Sophia Chen', 'client@acmecorp.com', '+1-555-0201', 'VP of Digital', 'Client', 'Acme Corp'],
    [roleMap.client, 'Daniel Brooks', 'client@novatech.io', '+1-555-0202', 'Product Lead', 'Client', 'NovaTech Solutions'],
  ];

  for (const u of users) {
    await db.execute(
      'INSERT INTO users (role_id, name, email, password_hash, phone, designation, department, company_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [u[0], u[1], u[2], passwordHash, u[3], u[4], u[5], u[6]]
    );
  }

  const userRows = await db.query('SELECT id, email FROM users');
  const userMap = Object.fromEntries(userRows.map((u) => [u.email, u.id]));

  // 5. Teams
  const teams = [
    ['Core Engineering', 'Full-stack web and API delivery team', 'Engineering', userMap['alex@worksphere.io']],
    ['Design Studio', 'Product design, prototyping, and brand systems', 'Design', userMap['priya@worksphere.io']],
    ['Growth & Sales', 'Lead qualification and client onboarding', 'Sales', userMap['marcus@worksphere.io']],
  ];
  for (const t of teams) {
    await db.execute(
      'INSERT INTO teams (name, description, department, leader_id) VALUES (?, ?, ?, ?)',
      t
    );
  }
  const teamRows = await db.query('SELECT id, name FROM teams');
  const teamMap = Object.fromEntries(teamRows.map((t) => [t.name, t.id]));

  await db.execute('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [teamMap['Core Engineering'], userMap['alex@worksphere.io']]);
  await db.execute('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [teamMap['Core Engineering'], userMap['manager@worksphere.io']]);
  await db.execute('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [teamMap['Design Studio'], userMap['priya@worksphere.io']]);
  await db.execute('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [teamMap['Growth & Sales'], userMap['marcus@worksphere.io']]);

  // 6. Lead Statuses (Section 3.2 FR-008)
  const statuses = [
    ['New', 'new', '#64748b', 1, 0, 0],
    ['Contacted', 'contacted', '#3b82f6', 2, 0, 0],
    ['Interested', 'interested', '#8b5cf6', 3, 0, 0],
    ['Meeting Scheduled', 'meeting_scheduled', '#06b6d4', 4, 0, 0],
    ['Proposal Sent', 'proposal_sent', '#f59e0b', 5, 0, 0],
    ['Negotiation', 'negotiation', '#ec4899', 6, 0, 0],
    ['Won', 'won', '#10b981', 7, 1, 0],
    ['Lost', 'lost', '#ef4444', 8, 0, 1],
  ];
  for (const s of statuses) {
    await db.execute(
      'INSERT INTO lead_statuses (name, slug, color, position, is_won, is_lost) VALUES (?, ?, ?, ?, ?, ?)',
      s
    );
  }
  const statusRows = await db.query('SELECT id, slug FROM lead_statuses');
  const statusMap = Object.fromEntries(statusRows.map((s) => [s.slug, s.id]));

  // 7. Leads
  const leads = [
    ['LD-1001', 'Sophia Chen', 'Acme Corp', 'client@acmecorp.com', '+1-555-0201', 'https://acmecorp.com', 'Retail & E-Commerce', 'Inbound Website', 'E-Commerce Platform Revamp', 45000, userMap['marcus@worksphere.io'], statusMap.won, 'High', 'Converted to Acme Corp E-Commerce Revamp project.', '2027-01-10', userMap['client@acmecorp.com']],
    ['LD-1002', 'Daniel Brooks', 'NovaTech Solutions', 'client@novatech.io', '+1-555-0202', 'https://novatech.io', 'SaaS', 'Referral', 'SaaS Analytics Dashboard', 32000, userMap['marcus@worksphere.io'], statusMap.won, 'High', 'Converted to NovaTech SaaS Dashboard.', '2027-01-12', userMap['client@novatech.io']],
    ['LD-1003', 'Hannah Sterling', 'Vanguard Logistics', 'hannah@vanguardlog.com', '+1-555-0310', 'https://vanguardlog.com', 'Logistics', 'LinkedIn', 'Fleet Tracking Portal', 58000, userMap['marcus@worksphere.io'], statusMap.proposal_sent, 'Urgent', 'Proposal sent for Q1 rollout.', '2027-01-05', null],
    ['LD-1004', 'Omar Farooq', 'FinEdge Capital', 'omar@finedge.co', '+1-555-0311', 'https://finedge.co', 'FinTech', 'Conference', 'Client Onboarding CRM', 28000, userMap['marcus@worksphere.io'], statusMap.negotiation, 'High', 'Reviewing MSA and payment milestones.', '2027-01-04', null],
    ['LD-1005', 'Claire Bennett', 'Lumina Health', 'claire@luminahealth.org', '+1-555-0312', 'https://luminahealth.org', 'Healthcare', 'Google Ads', 'Patient Portal Redesign', 24000, userMap['manager@worksphere.io'], statusMap.meeting_scheduled, 'Medium', 'Discovery call scheduled next week.', '2027-01-08', null],
    ['LD-1006', 'Victor Hugo', 'Apex Manufacturing', 'victor@apexmfg.com', '+1-555-0313', 'https://apexmfg.com', 'Manufacturing', 'Cold Outreach', 'ERP Integration', 65000, userMap['marcus@worksphere.io'], statusMap.new, 'Medium', 'Initial inquiry received.', '2027-01-09', null],
  ];
  for (const l of leads) {
    await db.execute(
      `INSERT INTO leads (lead_code, name, company_name, email, phone, website, industry, source, service_interested, estimated_value, assigned_to, status_id, priority, notes, next_followup_date, converted_client_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...l, userMap['manager@worksphere.io']]
    );
  }

  const leadRows = await db.query('SELECT id, lead_code FROM leads');
  const leadMap = Object.fromEntries(leadRows.map((l) => [l.lead_code, l.id]));

  await db.execute(
    'INSERT INTO lead_activities (lead_id, user_id, activity_type, description) VALUES (?, ?, ?, ?)',
    [leadMap['LD-1001'], userMap['marcus@worksphere.io'], 'Status Change', 'Lead converted to Won and linked to Acme Corp project']
  );
  await db.execute(
    'INSERT INTO lead_activities (lead_id, user_id, activity_type, description) VALUES (?, ?, ?, ?)',
    [leadMap['LD-1003'], userMap['marcus@worksphere.io'], 'Note', 'Sent detailed technical proposal and timeline estimate']
  );

  // 8. Projects
  const projects = [
    ['PRJ-2001', 'Acme Corp E-Commerce Revamp', userMap['client@acmecorp.com'], leadMap['LD-1001'], 'Complete storefront modernization, checkout optimization, and inventory sync.', 'Web Development', '2026-12-01', '2027-02-28', 'In Progress', 'High', userMap['manager@worksphere.io'], teamMap['Core Engineering'], 28000, 45000, 50],
    ['PRJ-2002', 'NovaTech SaaS Dashboard', userMap['client@novatech.io'], leadMap['LD-1002'], 'Multi-tenant analytics UI, role permissions, and billing portal.', 'Product Design & Dev', '2026-12-15', '2027-03-15', 'In Progress', 'Medium', userMap['manager@worksphere.io'], teamMap['Design Studio'], 20000, 32000, 25],
    ['PRJ-2003', 'Acme Mobile Companion', userMap['client@acmecorp.com'], null, 'iOS and Android companion app for warehouse barcode scanning.', 'Mobile App', '2027-01-05', '2027-04-01', 'Planning', 'Medium', userMap['manager@worksphere.io'], teamMap['Core Engineering'], 18000, 29000, 0],
  ];
  for (const p of projects) {
    await db.execute(
      `INSERT INTO projects (project_code, name, client_id, lead_id, description, category, start_date, deadline, status, priority, manager_id, team_id, planned_budget, agreed_revenue, progress)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p
    );
  }
  const projRows = await db.query('SELECT id, project_code, name FROM projects');
  const projMap = Object.fromEntries(projRows.map((p) => [p.project_code, p.id]));

  // Project Members & Dual Chat Channels
  for (const p of projRows) {
    await db.execute('INSERT INTO project_members (project_id, user_id, responsibility) VALUES (?, ?, ?)', [p.id, userMap['manager@worksphere.io'], 'Project Manager']);
    await db.execute('INSERT INTO project_members (project_id, user_id, responsibility) VALUES (?, ?, ?)', [p.id, userMap['alex@worksphere.io'], 'Lead Developer']);
    await db.execute('INSERT INTO project_members (project_id, user_id, responsibility) VALUES (?, ?, ?)', [p.id, userMap['priya@worksphere.io'], 'UI/UX Designer']);

    await db.execute('INSERT INTO chat_channels (project_id, name, channel_type) VALUES (?, ?, ?)', [p.id, `${p.name} - Internal Team`, 'internal']);
    await db.execute('INSERT INTO chat_channels (project_id, name, channel_type) VALUES (?, ?, ?)', [p.id, `${p.name} - Client Channel`, 'client']);
  }

  // 9. Tasks + Dependencies
  const tasks = [
    ['TSK-3001', projMap['PRJ-2001'], 'UX Wireframes & Design System', 'Create responsive Figma wireframes for storefront and checkout.', userMap['priya@worksphere.io'], '2026-12-01', '2026-12-18', 'High', 'Completed', 40, 38, 100, 1],
    ['TSK-3002', projMap['PRJ-2001'], 'Frontend Storefront Implementation', 'Build product catalog, cart drawer, and checkout pages in React.', userMap['alex@worksphere.io'], '2026-12-19', '2027-01-20', 'High', 'In Progress', 80, 44, 65, 2],
    ['TSK-3003', projMap['PRJ-2001'], 'Payment Gateway & Order API', 'Integrate Stripe webhooks and inventory reservation endpoints.', userMap['alex@worksphere.io'], '2027-01-10', '2027-02-05', 'Urgent', 'To Do', 50, 0, 0, 3],
    ['TSK-3004', projMap['PRJ-2001'], 'End-to-End QA & Load Testing', 'Run checkout regression suite and performance benchmarks.', userMap['priya@worksphere.io'], '2027-02-06', '2027-02-22', 'Medium', 'To Do', 30, 0, 0, 4],
    ['TSK-3005', projMap['PRJ-2002'], 'Information Architecture & IA Map', 'Define dashboard KPIs and navigation structure.', userMap['priya@worksphere.io'], '2026-12-15', '2026-12-30', 'Medium', 'Completed', 24, 22, 100, 1],
    ['TSK-3006', projMap['PRJ-2002'], 'Analytics Charts & Export Engine', 'Implement Recharts widgets and CSV/PDF export.', userMap['alex@worksphere.io'], '2027-01-02', '2027-01-28', 'High', 'In Progress', 60, 18, 30, 2],
  ];
  for (const t of tasks) {
    await db.execute(
      `INSERT INTO tasks (task_code, project_id, title, description, assigned_to, start_date, due_date, priority, status, estimated_hours, actual_hours, progress, position, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...t, userMap['manager@worksphere.io']]
    );
  }
  const taskRows = await db.query('SELECT id, task_code FROM tasks');
  const taskMap = Object.fromEntries(taskRows.map((t) => [t.task_code, t.id]));

  await db.execute('INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES (?, ?)', [taskMap['TSK-3002'], taskMap['TSK-3001']]);
  await db.execute('INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES (?, ?)', [taskMap['TSK-3004'], taskMap['TSK-3002']]);
  await db.execute('INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES (?, ?)', [taskMap['TSK-3004'], taskMap['TSK-3003']]);

  // 10. Milestones
  await db.execute(
    'INSERT INTO milestones (project_id, title, description, due_date, responsible_user_id, status, client_approved) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [projMap['PRJ-2001'], 'Design Sign-Off', 'Client approval on final storefront UI/UX.', '2026-12-20', userMap['priya@worksphere.io'], 'Completed', 1]
  );
  await db.execute(
    'INSERT INTO milestones (project_id, title, description, due_date, responsible_user_id, status, client_approved) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [projMap['PRJ-2001'], 'Beta Storefront Release', 'Staging deployment for client UAT.', '2027-02-01', userMap['alex@worksphere.io'], 'In Progress', 0]
  );
  await db.execute(
    'INSERT INTO milestones (project_id, title, description, due_date, responsible_user_id, status, client_approved) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [projMap['PRJ-2002'], 'Analytics MVP Demo', 'Interactive dashboard walkthrough with NovaTech.', '2027-01-30', userMap['alex@worksphere.io'], 'Pending', 0]
  );

  // 11. Project Budgets & Expenses
  const budgetItems = [
    [projMap['PRJ-2001'], 'Employee / Labor Cost', 18000],
    [projMap['PRJ-2001'], 'Software and Tools', 2500],
    [projMap['PRJ-2001'], 'Hosting and Infrastructure', 3500],
    [projMap['PRJ-2001'], 'Third-Party Services', 4000],
    [projMap['PRJ-2002'], 'Employee / Labor Cost', 14000],
    [projMap['PRJ-2002'], 'Software and Tools', 2000],
    [projMap['PRJ-2002'], 'Hosting and Infrastructure', 4000],
  ];
  for (const b of budgetItems) {
    await db.execute('INSERT INTO project_budgets (project_id, category, planned_amount) VALUES (?, ?, ?)', b);
  }

  const expenses = [
    ['EXP-4001', projMap['PRJ-2001'], 'Employee / Labor Cost', 'December Sprint Engineering & Design', 9500, '2026-12-28', userMap['manager@worksphere.io'], 'Approved'],
    ['EXP-4002', projMap['PRJ-2001'], 'Software and Tools', 'Figma & Testing SaaS Licenses', 1200, '2026-12-15', userMap['priya@worksphere.io'], 'Approved'],
    ['EXP-4003', projMap['PRJ-2001'], 'Hosting and Infrastructure', 'Staging Cloud Cluster', 1850, '2026-12-22', userMap['alex@worksphere.io'], 'Approved'],
    ['EXP-4004', projMap['PRJ-2002'], 'Employee / Labor Cost', 'Architecture & Design Sprint', 5200, '2026-12-29', userMap['manager@worksphere.io'], 'Approved'],
  ];
  for (const e of expenses) {
    await db.execute(
      'INSERT INTO expenses (expense_code, project_id, category, description, amount, expense_date, paid_by, approval_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      e
    );
  }

  // 12. Invoices & Payments
  await db.execute(
    'INSERT INTO invoices (invoice_number, project_id, client_id, amount, issue_date, due_date, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ['INV-2026-001', projMap['PRJ-2001'], userMap['client@acmecorp.com'], 22500, '2026-12-05', '2026-12-20', 'Paid', '50% Project Kickoff Deposit']
  );
  await db.execute(
    'INSERT INTO invoices (invoice_number, project_id, client_id, amount, issue_date, due_date, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ['INV-2027-002', projMap['PRJ-2001'], userMap['client@acmecorp.com'], 22500, '2027-01-01', '2027-01-31', 'Partially Paid', 'Milestone 2 Delivery Invoice']
  );
  await db.execute(
    'INSERT INTO invoices (invoice_number, project_id, client_id, amount, issue_date, due_date, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ['INV-2026-003', projMap['PRJ-2002'], userMap['client@novatech.io'], 16000, '2026-12-18', '2027-01-18', 'Paid', 'Initial 50% Retainer']
  );

  const invRows = await db.query('SELECT id, invoice_number, project_id FROM invoices');
  const invMap = Object.fromEntries(invRows.map((i) => [i.invoice_number, i]));

  await db.execute(
    'INSERT INTO payments (invoice_id, project_id, amount, payment_date, method, reference_no) VALUES (?, ?, ?, ?, ?, ?)',
    [invMap['INV-2026-001'].id, invMap['INV-2026-001'].project_id, 22500, '2026-12-12', 'Wire Transfer', 'TXN-ACME-881']
  );
  await db.execute(
    'INSERT INTO payments (invoice_id, project_id, amount, payment_date, method, reference_no) VALUES (?, ?, ?, ?, ?, ?)',
    [invMap['INV-2027-002'].id, invMap['INV-2027-002'].project_id, 10000, '2027-01-01', 'Wire Transfer', 'TXN-ACME-904']
  );
  await db.execute(
    'INSERT INTO payments (invoice_id, project_id, amount, payment_date, method, reference_no) VALUES (?, ?, ?, ?, ?, ?)',
    [invMap['INV-2026-003'].id, invMap['INV-2026-003'].project_id, 16000, '2026-12-24', 'ACH', 'TXN-NOVA-102']
  );

  // 13. Initial Chat Messages & Notifications
  const chInternal = await db.queryOne("SELECT id FROM chat_channels WHERE project_id = ? AND channel_type = 'internal'", [projMap['PRJ-2001']]);
  const chClient = await db.queryOne("SELECT id FROM chat_channels WHERE project_id = ? AND channel_type = 'client'", [projMap['PRJ-2001']]);

  if (chInternal) {
    await db.execute(
      'INSERT INTO chat_messages (channel_id, sender_id, content, read_by_json) VALUES (?, ?, ?, ?)',
      [chInternal.id, userMap['manager@worksphere.io'], 'Team: let us aim to wrap up the storefront cart drawer before Friday review.', JSON.stringify([userMap['manager@worksphere.io']])]
    );
    await db.execute(
      'INSERT INTO chat_messages (channel_id, sender_id, content, read_by_json) VALUES (?, ?, ?, ?)',
      [chInternal.id, userMap['alex@worksphere.io'], 'On it! Checkout validation and cart state are 65% done.', JSON.stringify([userMap['alex@worksphere.io']])]
    );
  }
  if (chClient) {
    await db.execute(
      'INSERT INTO chat_messages (channel_id, sender_id, content, read_by_json) VALUES (?, ?, ?, ?)',
      [chClient.id, userMap['manager@worksphere.io'], 'Hi Sophia, Design Sign-Off is complete and storefront development is underway!', JSON.stringify([userMap['manager@worksphere.io']])]
    );
    await db.execute(
      'INSERT INTO chat_messages (channel_id, sender_id, content, read_by_json) VALUES (?, ?, ?, ?)',
      [chClient.id, userMap['client@acmecorp.com'], 'Awesome, looking forward to the Beta Storefront preview!', JSON.stringify([userMap['client@acmecorp.com']])]
    );
  }

  await db.execute(
    'INSERT INTO notifications (user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?)',
    [userMap['alex@worksphere.io'], 'task_assigned', 'New Task Assigned', 'You were assigned "Frontend Storefront Implementation"', `/projects/${projMap['PRJ-2001']}`]
  );
  await db.execute(
    'INSERT INTO notifications (user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?)',
    [userMap['client@acmecorp.com'], 'milestone_update', 'Milestone Completed', 'Milestone "Design Sign-Off" has been marked completed.', `/projects/${projMap['PRJ-2001']}`]
  );

  await db.execute(
    'INSERT INTO activity_logs (user_id, module, entity_type, entity_id, action, details) VALUES (?, ?, ?, ?, ?, ?)',
    [userMap['superadmin@worksphere.io'], 'System', 'seed', 1, 'SYSTEM_SEED', 'Initial WorkSphere database seeded with demo data']
  );

  return true;
}

if (require.main === module) {
  db.initDatabase()
    .then(() => seedIfEmpty())
    .then((seeded) => {
      console.log(seeded ? 'WorkSphere MySQL database seeded successfully.' : 'Database already contains data; skipping seed.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err.message);
      process.exit(1);
    });
}

module.exports = { seedIfEmpty };
