import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

// Configure isolated test environment BEFORE importing app/db modules
const tempDbFile = path.join(os.tmpdir(), `tenantos-test-${Date.now()}.json`);
process.env.NODE_ENV = 'test';
process.env.TENANTOS_DB_PATH = tempDbFile;
process.env.MONGODB_URI = '';

const { createApiApp } = await import('../src/server/app.ts');
const { db } = await import('../src/server/db/store.ts');
const { seedSystemData } = await import('../src/server/db/seed.ts');

let server: http.Server;
let baseUrl = '';

async function req(
  pathname: string,
  options: {
    method?: string;
    token?: string;
    cookie?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
) {
  const headers: Record<string, string> = {
    'X-Requested-With': 'TenantOS-Client',
    ...(options.headers || {}),
  };
  if (options.token) headers['Authorization'] = `Bearer ${options.token}`;
  if (options.cookie) headers['Cookie'] = options.cookie;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${pathname}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const setCookie = res.headers.get('set-cookie') || '';
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, setCookie, cacheControl: res.headers.get('cache-control') };
}

function extractCookieValue(setCookie: string): string {
  return setCookie.split(';')[0] || '';
}

async function runTests() {
  await db.connect();
  await seedSystemData();

  const app = createApiApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });

  const results: string[] = [];
  const pass = (name: string) => {
    results.push(`PASS: ${name}`);
    console.log(`  [PASS] ${name}`);
  };

  try {
    const health = await req('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    assert.equal(health.data.dependencies.database.status, 'ok');
    assert.equal(health.data.dependencies.database.mode, 'local_file');
    assert.ok(Number.isFinite(Date.parse(health.data.timestamp)));
    assert.equal(health.cacheControl, 'no-store');
    pass('Readiness reports database health and backend mode');

    const live = await req('/api/health/live');
    assert.equal(live.status, 200);
    assert.equal(live.data.status, 'ok');
    assert.ok(Number.isInteger(live.data.uptimeSeconds));
    assert.ok(Number.isFinite(Date.parse(live.data.timestamp)));
    assert.equal(live.cacheControl, 'no-store');
    pass('Liveness remains available independently of readiness');

    const ready = await req('/api/health/ready');
    assert.equal(ready.status, 200);
    assert.equal(ready.data.dependencies.database.status, 'ok');
    pass('Dedicated readiness probe reports dependency status');

    // 1. Unauthorized access rejected
    const unauthRes = await req('/api/tenants/dashboard');
    assert.equal(unauthRes.status, 401);
    pass('Rejects unauthenticated access to protected tenant routes (401)');

    // 2. NoSQL injection attempt rejected cleanly
    const nosqlRes = await req('/api/auth/login', {
      method: 'POST',
      body: { email: { $ne: null }, password: { $gt: '' } },
    });
    assert.equal(nosqlRes.status, 400);
    pass('Sanitizes and blocks NoSQL operator injection payloads');

    // 3. Register Company A + OTP Verification
    const regA = await req('/api/auth/register-company', {
      method: 'POST',
      body: {
        companyName: 'Alpha Meridian Corp',
        industry: 'Cloud Infrastructure',
        companySize: '11-50',
        country: 'United States',
        fullName: 'Alice Owner',
        email: 'alice@alpha.test',
        password: 'Password123',
      },
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.devOtpPreview, 'Dev OTP should be issued in test mode');

    // Cannot log in before verifying email
    const preVerifyLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'alice@alpha.test', password: 'Password123' },
    });
    assert.equal(preVerifyLogin.status, 403);
    pass('Blocks login until 6-digit email OTP verification completes');

    const verifyA = await req('/api/auth/verify-email', {
      method: 'POST',
      body: { email: 'alice@alpha.test', otp: regA.data.devOtpPreview },
    });
    assert.equal(verifyA.status, 200);
    assert.ok(verifyA.data.accessToken);
    const tokenA = verifyA.data.accessToken as string;
    const tenantAId = verifyA.data.tenant._id as string;
    const cookieA = extractCookieValue(verifyA.setCookie);
    pass('Company A registered, email OTP verified, and JWT session issued');

    // 4. Refresh token rotation & replay detection
    const refresh1 = await req('/api/auth/refresh', { method: 'POST', cookie: cookieA });
    assert.equal(refresh1.status, 200);
    assert.ok(refresh1.data.accessToken);
    // Replaying the already-rotated cookieA must fail (401)
    const replayAttempt = await req('/api/auth/refresh', { method: 'POST', cookie: cookieA });
    assert.equal(replayAttempt.status, 401);
    pass('Refresh token rotation works and detects token replay attacks');

    // 5. Register & verify Company B
    const regB = await req('/api/auth/register-company', {
      method: 'POST',
      body: {
        companyName: 'Beta Kestrel Labs',
        industry: 'Biotech',
        companySize: '51-200',
        country: 'Germany',
        fullName: 'Bob Owner',
        email: 'bob@beta.test',
        password: 'Password456',
      },
    });
    assert.equal(regB.status, 201);
    const verifyB = await req('/api/auth/verify-email', {
      method: 'POST',
      body: { email: 'bob@beta.test', otp: regB.data.devOtpPreview },
    });
    assert.equal(verifyB.status, 200);
    const tokenB = verifyB.data.accessToken as string;
    const tenantBId = verifyB.data.tenant._id as string;
    const ownerBId = verifyB.data.user._id as string;
    assert.notEqual(tenantAId, tenantBId);
    pass('Company B registered independently with distinct tenantId');

    // 6. CROSS-TENANT ISOLATION & IDOR PROTECTION TESTS
    // 6a. Tenant A attempts to read Tenant B's employee directly by ID
    const idorRead = await req(`/api/employees/${ownerBId}`, { token: tokenA });
    assert.equal(idorRead.status, 404);

    // 6b. Tenant A attempts to tamper with Tenant B's employee via PATCH
    const idorPatch = await req(`/api/employees/${ownerBId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { status: 'suspended' },
    });
    assert.equal(idorPatch.status, 404);

    // 6c. Tenant A attempts to spoof X-Tenant-ID header for Tenant B
    const headerSpoof = await req('/api/tenants/dashboard', {
      token: tokenA,
      headers: { 'X-Tenant-ID': tenantBId },
    });
    assert.equal(headerSpoof.status, 403);

    // 6d. Tenant A attempts to modify Tenant B's role by ID
    const rolesB = await req('/api/rbac/roles', { token: tokenB });
    const betaEmployeeRole = rolesB.data.roles.find((r: any) => r.slug === 'employee');
    const idorRolePatch = await req(`/api/rbac/roles/${betaEmployeeRole._id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { permissions: ['dashboard:view'] },
    });
    assert.equal(idorRolePatch.status, 404);
    pass('Strict cross-tenant isolation blocks IDOR reads, writes, and tenantId header spoofing');

    // 7. Subscription Plan Limit Enforcement
    const customRoleOnFree = await req('/api/rbac/roles', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Auditor', description: 'Test', level: 35, permissions: ['dashboard:view', 'audit:read'] },
    });
    assert.equal(customRoleOnFree.status, 403);
    assert.equal(customRoleOnFree.data.code, 'PLAN_LIMIT_REACHED');

    const extraWsOnFree = await req('/api/tenants/workspaces', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Staging', region: 'eu-central-1', environment: 'staging' },
    });
    assert.equal(extraWsOnFree.status, 403);

    // Upgrade Company A to Starter via Mock Billing
    const upgradeA = await req('/api/billing/subscription/change', {
      method: 'POST',
      token: tokenA,
      body: { planCode: 'starter', billingCycle: 'annual' },
    });
    assert.equal(upgradeA.status, 200);

    const customRoleOnStarter = await req('/api/rbac/roles', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Auditor', description: 'Compliance', level: 35, permissions: ['dashboard:view', 'audit:read'] },
    });
    assert.equal(customRoleOnStarter.status, 201);
    pass('Subscription quotas enforce Free limits and unlock custom roles upon upgrade');

    // 8. Employee Invitation, Acceptance, and RBAC Enforcement
    const rolesA = await req('/api/rbac/roles', { token: tokenA });
    const empRoleA = rolesA.data.roles.find((r: any) => r.slug === 'employee');
    const inviteRes = await req('/api/employees/invitations', {
      method: 'POST',
      token: tokenA,
      body: { email: 'charlie@alpha.test', roleId: empRoleA._id },
    });
    assert.equal(inviteRes.status, 201);
    assert.ok(inviteRes.data.devInviteToken);

    const acceptRes = await req('/api/employees/invitations/accept', {
      method: 'POST',
      body: {
        token: inviteRes.data.devInviteToken,
        fullName: 'Charlie Member',
        jobTitle: 'Backend Engineer',
        department: 'Engineering',
        password: 'Password789',
      },
    });
    assert.equal(acceptRes.status, 201);

    const loginEmp = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'charlie@alpha.test', password: 'Password789' },
    });
    assert.equal(loginEmp.status, 200);
    const empToken = loginEmp.data.accessToken as string;

    // Employee can view dashboard, but CANNOT invite users, change billing, or access Super Admin
    const empDash = await req('/api/tenants/dashboard', { token: empToken });
    assert.equal(empDash.status, 200);

    const empInviteBlocked = await req('/api/employees/invitations', {
      method: 'POST',
      token: empToken,
      body: { email: 'unauthorized@alpha.test', roleId: empRoleA._id },
    });
    assert.equal(empInviteBlocked.status, 403);

    const empBillingBlocked = await req('/api/billing/subscription/change', {
      method: 'POST',
      token: empToken,
      body: { planCode: 'enterprise', billingCycle: 'monthly' },
    });
    assert.equal(empBillingBlocked.status, 403);

    const empSuperBlocked = await req('/api/superadmin/overview', { token: empToken });
    assert.equal(empSuperBlocked.status, 403);
    pass('Employee invitation acceptance works and RBAC blocks unauthorized privilege operations');

    // 9. Audit Log Tenant Isolation & Sensitive Data Hygiene
    const auditA = await req('/api/observability/audit-logs', { token: tokenA });
    assert.equal(auditA.status, 200);
    const logsText = JSON.stringify(auditA.data.logs);
    assert.ok(!logsText.includes('bob@beta.test'), 'Tenant A audit logs must never expose Tenant B actors');
    assert.ok(!logsText.includes('Password123'), 'Audit logs must never store plaintext passwords');
    assert.ok(!logsText.includes(regA.data.devOtpPreview), 'Audit logs must never store OTPs');
    pass('Audit logs are strictly tenant-isolated and sanitized of secrets');

    // 10. Super Admin One-Time Bootstrap & Lockout
    const claim1 = await req('/api/auth/claim-superadmin', {
      method: 'POST',
      body: { fullName: 'Root Architect', email: 'root@tenantos.test', password: 'SuperPassword99' },
    });
    assert.equal(claim1.status, 201);
    const superToken = claim1.data.accessToken as string;

    // Second claim attempt must fail (409)
    const claim2 = await req('/api/auth/claim-superadmin', {
      method: 'POST',
      body: { fullName: 'Attacker', email: 'evil@tenantos.test', password: 'EvilPassword99' },
    });
    assert.equal(claim2.status, 409);

    const platformOverview = await req('/api/superadmin/overview', { token: superToken });
    assert.equal(platformOverview.status, 200);
    assert.equal(platformOverview.data.metrics.totalTenants, 2);
    pass('Super Admin one-time claim locks after bootstrap and serves platform analytics');

    console.log(`\nAll ${results.length} automated security and multi-tenant tests passed.`);
  } finally {
    server.close();
    if (fs.existsSync(tempDbFile)) {
      fs.unlinkSync(tempDbFile);
    }
  }
}

runTests().catch((err) => {
  console.error('\n[FAIL] Security test suite failed:', err);
  if (fs.existsSync(tempDbFile)) {
    fs.unlinkSync(tempDbFile);
  }
  process.exit(1);
});
