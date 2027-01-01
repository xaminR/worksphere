const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');

process.env.DB_DIALECT = 'sqlite';
process.env.SQLITE_PATH = ':memory:';

const app = require('../src/app');
const db = require('../src/db');
const { seedIfEmpty } = require('../src/db/seed');

let server;
let baseUrl;

async function req(method, urlPath, body = null, token = null) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, data: json };
}

describe('WorkSphere Platform API & Business Rules', () => {
  let adminToken;
  let clientToken;
  let employeeToken;

  before(async () => {
    await seedIfEmpty();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  });

  it('authenticates Super Admin, Employee, and Client with JWT + Refresh Token', async () => {
    const bad = await req('POST', '/api/auth/login', { email: 'superadmin@worksphere.io', password: 'wrong' });
    assert.equal(bad.status, 401);

    const adminLogin = await req('POST', '/api/auth/login', { email: 'superadmin@worksphere.io', password: 'Password123!' });
    assert.equal(adminLogin.status, 200);
    assert.ok(adminLogin.data.accessToken);
    adminToken = adminLogin.data.accessToken;

    const refreshRes = await req('POST', '/api/auth/refresh', { refreshToken: adminLogin.data.refreshToken });
    assert.equal(refreshRes.status, 200);
    assert.ok(refreshRes.data.accessToken);

    const empLogin = await req('POST', '/api/auth/login', { email: 'alex@worksphere.io', password: 'Password123!' });
    assert.equal(empLogin.status, 200);
    employeeToken = empLogin.data.accessToken;

    const cliLogin = await req('POST', '/api/auth/login', { email: 'client@acmecorp.com', password: 'Password123!' });
    assert.equal(cliLogin.status, 200);
    clientToken = cliLogin.data.accessToken;
  });

  it('enforces client isolation on projects, finances, and internal chat (BR-005, BR-006, BR-014)', async () => {
    const cliProjects = await req('GET', '/api/projects', null, clientToken);
    assert.equal(cliProjects.status, 200);
    // Client Acme Corp should only see Acme Corp projects, never NovaTech
    const names = cliProjects.data.projects.map((p) => p.name);
    assert.ok(names.some((n) => n.includes('Acme')));
    assert.ok(!names.some((n) => n.includes('NovaTech')));
    assert.equal(cliProjects.data.projects[0].planned_budget, undefined);

    // Client cannot access financial overview
    const finRes = await req('GET', '/api/finance/overview', null, clientToken);
    assert.equal(finRes.status, 403);

    // Client cannot access internal chat channels
    const chRes = await req('GET', '/api/channels', null, clientToken);
    assert.equal(chRes.status, 200);
    assert.ok(chRes.data.channels.every((c) => c.channel_type === 'client'));
  });

  it('imports leads with validation & duplicate detection, and converts lead to project (FR-010, BR-011)', async () => {
    const importRes = await req(
      'POST',
      '/api/leads/import',
      {
        rows: [
          { Name: 'Test Lead One', Email: 'test1@example.com', Company: 'TestCo', 'Estimated Value': '15000' },
          { Name: '', Email: 'invalid-email', Company: 'BadRow' },
          { Name: 'Duplicate Lead', Email: 'test1@example.com', Company: 'DupCo' },
        ],
      },
      adminToken
    );
    assert.equal(importRes.status, 200);
    assert.equal(importRes.data.successCount, 1);
    assert.equal(importRes.data.failedCount, 2);

    const leadsRes = await req('GET', '/api/leads?search=TestCo', null, adminToken);
    assert.equal(leadsRes.status, 200);
    const leadId = leadsRes.data.leads[0].id;

    const convRes = await req('POST', `/api/leads/${leadId}/convert`, { project_name: 'TestCo Portal', planned_budget: 10000 }, adminToken);
    assert.equal(convRes.status, 201);
    assert.ok(convRes.data.projectId);
  });

  it('updates task schedule via drag-and-drop and recalculates project progress (BR-009, BR-010, BR-015)', async () => {
    const projRes = await req('GET', '/api/projects', null, adminToken);
    const proj = projRes.data.projects.find((p) => p.project_code === 'PRJ-2001');

    const tasksRes = await req('GET', `/api/tasks?project_id=${proj.id}`, null, adminToken);
    const todoTask = tasksRes.data.tasks.find((t) => t.status === 'To Do');

    const schedRes = await req(
      'PATCH',
      `/api/tasks/${todoTask.id}/schedule`,
      { start_date: '2027-01-15', due_date: '2027-02-10' },
      adminToken
    );
    assert.equal(schedRes.status, 200);
    assert.equal(schedRes.data.task.due_date, '2027-02-10');

    const statusRes = await req('PATCH', `/api/tasks/${todoTask.id}/status`, { status: 'Completed' }, adminToken);
    assert.equal(statusRes.status, 200);
    assert.ok(statusRes.data.projectProgress > 0);
  });

  it('calculates financial overview, net profit, and budget utilization accurately (FR-031, FR-035)', async () => {
    const finRes = await req('GET', '/api/finance/overview', null, adminToken);
    assert.equal(finRes.status, 200);
    const { totalRevenue, totalExpenses, netProfit, totalInvoiced, outstandingPayments } = finRes.data.summary;
    assert.equal(netProfit, totalRevenue - totalExpenses);
    assert.equal(outstandingPayments, Math.max(0, totalInvoiced - totalRevenue));
  });
});
