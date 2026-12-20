import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { after, before, beforeEach, test } from "node:test";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

const configuredTestUri =
  process.env.MONGODB_TEST_URI || "mongodb://127.0.0.1:27017/tenantos_member4_test";
const configuredTestUrl = new URL(configuredTestUri);
if (configuredTestUrl.pathname !== "/tenantos_member4_test") {
  throw new Error("MONGODB_TEST_URI must use the tenantos_member4_test database name.");
}

configuredTestUrl.pathname = `/tenantos_member4_test_${randomBytes(6).toString("hex")}`;
const testMongoUri = configuredTestUrl.toString();
process.env.MONGODB_URI = testMongoUri;
process.env.JWT_SECRET = randomBytes(64).toString("hex");
process.env.JWT_EXPIRES_IN = "1h";

const [{ default: app }, { default: User }, { default: Organization }] =
  await Promise.all([
    import("../src/app.js"),
    import("../src/models/User.js"),
    import("../src/models/Organization.js"),
  ]);

let server;
let baseUrl;

before(async () => {
  await mongoose.connect(testMongoUri);
  await User.init();
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Organization.deleteMany({})]);
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

async function request(path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  return {
    status: response.status,
    requestId: response.headers.get("x-request-id"),
    body: await response.json(),
  };
}

async function registerAccount(email, extraFields = {}) {
  return request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Taylor Admin",
      organizationName: "Example Workspace",
      email,
      password: "A-strong-password-123",
      ...extraFields,
    },
  });
}

test("registration creates a hashed-password organization admin and ignores role input", async () => {
  const result = await registerAccount("admin@example.test", { role: "superadmin" });

  assert.equal(result.status, 201);
  assert.equal(result.body.user.role, "admin");
  assert.equal(result.body.user.email, "admin@example.test");
  assert.ok(result.body.user.organizationId);
  assert.ok(result.body.token);
  assert.equal("passwordHash" in result.body.user, false);

  const savedUser = await User.findOne({ email: "admin@example.test" }).select("+passwordHash");
  assert.notEqual(savedUser.passwordHash, "A-strong-password-123");
  assert.equal(await bcrypt.compare("A-strong-password-123", savedUser.passwordHash), true);
});

test("registration rejects invalid inputs without creating an organization", async () => {
  const invalidEmail = await registerAccount("not-an-email");
  const missingBody = await request("/api/auth/register", { method: "POST" });
  const nullBody = await request("/api/auth/register", { method: "POST", body: null });
  const shortPassword = await request("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Taylor Admin",
      organizationName: "Example Workspace",
      email: "valid@example.test",
      password: "short",
    },
  });

  assert.equal(invalidEmail.status, 400);
  assert.equal(missingBody.status, 400);
  assert.equal(nullBody.status, 400);
  assert.equal(shortPassword.status, 400);
  assert.equal(await Organization.countDocuments(), 0);
  assert.equal(await User.countDocuments(), 0);
});

test("duplicate registration returns conflict and does not create another organization", async () => {
  assert.equal((await registerAccount("duplicate@example.test")).status, 201);
  const duplicate = await registerAccount("duplicate@example.test");

  assert.equal(duplicate.status, 409);
  assert.equal(await Organization.countDocuments(), 1);
});

test("login accepts correct credentials and rejects incorrect credentials", async () => {
  await registerAccount("login@example.test");
  const success = await request("/api/auth/login", {
    method: "POST",
    body: { email: "LOGIN@example.test", password: "A-strong-password-123" },
  });
  const failure = await request("/api/auth/login", {
    method: "POST",
    body: { email: "login@example.test", password: "incorrect-password" },
  });
  const missingBody = await request("/api/auth/login", {
    method: "POST",
    body: null,
  });

  assert.equal(success.status, 200);
  assert.ok(success.body.token);
  assert.equal(success.body.user.email, "login@example.test");
  assert.equal("passwordHash" in success.body.user, false);
  assert.equal(failure.status, 401);
  assert.equal(missingBody.status, 400);
});

test("API responses include a traceable request ID", async () => {
  const result = await request("/api/not-a-route");

  assert.equal(result.status, 404);
  assert.match(result.requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(result.body.requestId, result.requestId);
});

test("successful responses receive unique request IDs", async () => {
  const first = await request("/api/health");
  const second = await request("/api/health");
  assert.deepEqual([first.status, second.status], [200, 200]);
  assert.match(first.requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.match(second.requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.notEqual(first.requestId, second.requestId);
});

test("protected profile rejects missing, malformed, invalid, and expired JWTs", async () => {
  const account = await registerAccount("token@example.test");
  const expiredToken = jwt.sign(
    { sub: account.body.user.id },
    process.env.JWT_SECRET,
    { expiresIn: -1 }
  );
  const missing = await request("/api/auth/me");
  const malformedHeader = await request("/api/auth/me", { token: "not-a-jwt" });
  const invalid = await request("/api/auth/me", { token: "aaa.bbb.ccc" });
  const expired = await request("/api/auth/me", { token: expiredToken });
  const tokenWithTrailingValue = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${account.body.token} extra` },
  });

  for (const result of [missing, malformedHeader, invalid, expired]) {
    assert.equal(result.status, 401);
  }
  assert.equal(tokenWithTrailingValue.status, 401);
});

test("valid JWT grants profile access without exposing the password hash", async () => {
  const account = await registerAccount("profile@example.test");
  const result = await request("/api/auth/me", { token: account.body.token });

  assert.equal(result.status, 200);
  assert.equal(result.body.user.email, "profile@example.test");
  assert.equal("passwordHash" in result.body.user, false);
});

test("authenticated users can update only their own full name", async () => {
  const account = await registerAccount("profile-update@example.test");
  const profileUrl = "/api/auth/me";
  const updated = await request(profileUrl, {
    method: "PATCH",
    token: account.body.token,
    body: { fullName: "  Updated Name  " },
  });
  const attempts = await Promise.all([
    request(profileUrl, {
      method: "PATCH",
      token: account.body.token,
      body: { fullName: "Changed", role: "admin" },
    }),
    request(profileUrl, {
      method: "PATCH",
      token: account.body.token,
      body: { fullName: "   " },
    }),
    request(profileUrl, { method: "PATCH", body: { fullName: "Unauthenticated" } }),
  ]);
  const savedUser = await User.findById(account.body.user.id).lean();

  assert.equal(updated.status, 200);
  assert.equal(updated.body.user.fullName, "Updated Name");
  assert.equal(updated.body.user.email, "profile-update@example.test");
  assert.equal("passwordHash" in updated.body.user, false);
  assert.deepEqual(attempts.map((result) => result.status), [400, 400, 401]);
  assert.equal(savedUser.fullName, "Updated Name");
  assert.equal(savedUser.role, "admin");
});

test("organization access is scoped to the authenticated tenant for reads and writes", async () => {
  const first = await registerAccount("first@example.test");
  const second = await registerAccount("second@example.test");
  const firstId = first.body.user.organizationId;
  const secondId = second.body.user.organizationId;

  const ownRead = await request(`/api/organizations/${firstId}`, { token: first.body.token });
  const crossTenantRead = await request(`/api/organizations/${secondId}`, {
    token: first.body.token,
  });
  const crossTenantWrite = await request(`/api/organizations/${secondId}`, {
    method: "PATCH",
    token: first.body.token,
    body: { name: "Changed by another tenant" },
  });
  const ownWrite = await request(`/api/organizations/${firstId}`, {
    method: "PATCH",
    token: first.body.token,
    body: { name: "Updated Workspace" },
  });
  const secondAfterAttempt = await Organization.findById(secondId).lean();

  assert.equal(ownRead.status, 200);
  assert.equal(ownRead.body.organization.id, firstId);
  assert.equal(crossTenantRead.status, 403);
  assert.equal(crossTenantWrite.status, 403);
  assert.equal(ownWrite.status, 200);
  assert.equal(ownWrite.body.organization.name, "Updated Workspace");
  assert.equal(secondAfterAttempt.name, "Example Workspace");
});

test("organization updates reject attempts to change tenant ownership", async () => {
  const account = await registerAccount("ownership@example.test");
  const result = await request(`/api/organizations/${account.body.user.organizationId}`, {
    method: "PATCH",
    token: account.body.token,
    body: { name: "Renamed", organizationId: "aaaaaaaaaaaaaaaaaaaaaaaa" },
  });
  const savedOrganization = await Organization.findById(account.body.user.organizationId).lean();

  assert.equal(result.status, 400);
  assert.equal(savedOrganization.name, "Example Workspace");
});

test("admins can create and list members, while members cannot use admin actions", async () => {
  const admin = await registerAccount("owner@example.test");
  const organizationId = admin.body.user.organizationId;
  const createdMember = await request(`/api/organizations/${organizationId}/members`, {
    method: "POST",
    token: admin.body.token,
    body: {
      fullName: "Morgan Member",
      email: "member@example.test",
      password: "A-member-password-123",
    },
  });

  assert.equal(createdMember.status, 201);
  assert.equal(createdMember.body.user.role, "member");
  assert.equal("passwordHash" in createdMember.body.user, false);

  const memberRecord = await User.findOne({ email: "member@example.test" }).select(
    "+passwordHash"
  );
  assert.equal(await bcrypt.compare("A-member-password-123", memberRecord.passwordHash), true);

  const memberLogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: "member@example.test", password: "A-member-password-123" },
  });
  const memberToken = memberLogin.body.token;
  const forgedRoleToken = jwt.sign(
    { sub: memberLogin.body.user.id, role: "admin" },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );
  const forgedTenantToken = jwt.sign(
    {
      sub: memberLogin.body.user.id,
      role: "member",
      organizationId: "aaaaaaaaaaaaaaaaaaaaaaaa",
    },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );
  const memberOrganization = await request(`/api/organizations/${organizationId}`, {
    token: memberToken,
  });
  const forgedRoleAccess = await request(
    `/api/organizations/${organizationId}/members`,
    { token: forgedRoleToken }
  );
  const forgedTenantAccess = await request(
    "/api/organizations/aaaaaaaaaaaaaaaaaaaaaaaa",
    { token: forgedTenantToken }
  );
  const adminList = await request(`/api/organizations/${organizationId}/members`, {
    token: admin.body.token,
  });
  const memberList = await request(`/api/organizations/${organizationId}/members`, {
    token: memberToken,
  });
  const memberUpdate = await request(`/api/organizations/${organizationId}`, {
    method: "PATCH",
    token: memberToken,
    body: { name: "Member attempted update" },
  });

  assert.equal(adminList.status, 200);
  assert.deepEqual(adminList.body.members.map((user) => user.role), ["admin", "member"]);
  assert.equal("passwordHash" in adminList.body.members[0], false);
  assert.equal(memberOrganization.status, 200);
  assert.equal(forgedRoleAccess.status, 403);
  assert.equal(forgedTenantAccess.status, 403);
  assert.equal(memberList.status, 403);
  assert.equal(memberUpdate.status, 403);
});

test("member creation rejects role assignment and duplicate email addresses", async () => {
  const admin = await registerAccount("member-owner@example.test");
  const membersUrl = `/api/organizations/${admin.body.user.organizationId}/members`;
  const body = {
    fullName: "Another Member",
    email: "another-member@example.test",
    password: "A-member-password-123",
  };
  const roleAttempt = await request(membersUrl, {
    method: "POST",
    token: admin.body.token,
    body: { ...body, role: "admin" },
  });
  const created = await request(membersUrl, {
    method: "POST",
    token: admin.body.token,
    body,
  });
  const duplicate = await request(membersUrl, {
    method: "POST",
    token: admin.body.token,
    body,
  });

  assert.equal(roleAttempt.status, 400);
  assert.equal(created.status, 201);
  assert.equal(created.body.user.role, "member");
  assert.equal(duplicate.status, 409);
});

test("organization routes reject malformed IDs and unauthenticated requests", async () => {
  const account = await registerAccount("malformed-id@example.test");
  const malformed = await request("/api/organizations/not-an-id", {
    token: account.body.token,
  });
  const unauthenticated = await request("/api/organizations/aaaaaaaaaaaaaaaaaaaaaaaa");

  assert.equal(malformed.status, 400);
  assert.equal(unauthenticated.status, 401);
});
