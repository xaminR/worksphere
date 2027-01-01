const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');
const db = require('../src/db');
const { seedIfEmpty } = require('../src/db/seed');

let server;
let baseUrl;
let mysqlAvailable = true;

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

describe('WorkSphere Platform API & Business Rules (XAMPP MySQL)', () => {
  let adminToken;
  let clientToken;

  before(async () => {
    try {
      await db.initDatabase();
      await seedIfEmpty();
      server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, resolve));
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
    } catch (err) {
      mysqlAvailable = false;
      console.warn('Skipping live MySQL tests (XAMPP MySQL not running):', err.message);
    }
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.close();
  });

  it('authenticates Super Admin and Client with JWT + Refresh Token', async (t) => {
    if (!mysqlAvailable) return t.skip('XAMPP MySQL not running');

    const bad = await req('POST', '/api/auth/login', { email: 'superadmin@worksphere.io', password: 'wrong' });
    assert.equal(bad.status, 401);

    const adminLogin = await req('POST', '/api/auth/login', { email: 'superadmin@worksphere.io', password: 'Password123!' });
    assert.equal(adminLogin.status, 200);
    assert.ok(adminLogin.data.accessToken);
    adminToken = adminLogin.data.accessToken;

    const refreshRes = await req('POST', '/api/auth/refresh', { refreshToken: adminLogin.data.refreshToken });
    assert.equal(refreshRes.status, 200);
    assert.ok(refreshRes.data.accessToken);

    const cliLogin = await req('POST', '/api/auth/login', { email: 'client@acmecorp.com', password: 'Password123!' });
    assert.equal(cliLogin.status, 200);
    clientToken = cliLogin.data.accessToken;
  });

  it('enforces client isolation on projects, finances, and internal chat', async (t) => {
    if (!mysqlAvailable) return t.skip('XAMPP MySQL not running');

    const cliProjects = await req('GET', '/api/projects', null, clientToken);
    assert.equal(cliProjects.status, 200);
    const names = cliProjects.data.projects.map((p) => p.name);
    assert.ok(names.some((n) => n.includes('Acme')));
    assert.ok(!names.some((n) => n.includes('NovaTech')));
    assert.equal(cliProjects.data.projects[0].planned_budget, undefined);

    const finRes = await req('GET', '/api/finance/overview', null, clientToken);
    assert.equal(finRes.status, 403);

    const chRes = await req('GET', '/api/channels', null, clientToken);
    assert.equal(chRes.status, 200);
    assert.ok(chRes.data.channels.every((c) => c.channel_type === 'client'));
  });

  it('calculates financial overview, net profit, and outstanding payments', async (t) => {
    if (!mysqlAvailable) return t.skip('XAMPP MySQL not running');

    const finRes = await req('GET', '/api/finance/overview', null, adminToken);
    assert.equal(finRes.status, 200);
    const { totalRevenue, totalExpenses, netProfit, totalInvoiced, outstandingPayments } = finRes.data.summary;
    assert.equal(netProfit, totalRevenue - totalExpenses);
    assert.equal(outstandingPayments, Math.max(0, totalInvoiced - totalRevenue));
  });
});
