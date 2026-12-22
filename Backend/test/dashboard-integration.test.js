import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { after, before, beforeEach, test } from "node:test";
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

const [
  { default: app },
  { default: User },
  { default: Organization },
] = await Promise.all([
  import("../src/app.js"),
  import("../src/models/User.js"),
  import("../src/models/Organization.js"),
]);

let server;
let baseUrl;

before(async () => {
  await mongoose.connect(testMongoUri);
  await Promise.all([User.init(), Organization.init()]);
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

async function getDashboard(token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${baseUrl}/api/dashboard`, { headers });
  return { status: response.status, body: await response.json() };
}

function createToken(userId) {
  return jwt.sign({ sub: userId.toString() }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });
}

async function createUser(organizationId, email, role = "member") {
  return User.create({
    fullName: email.split("@")[0],
    email,
    passwordHash: "test-hash",
    organizationId,
    role,
  });
}

test("dashboard requires an authenticated user", async () => {
  const response = await getDashboard();

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Authentication required.");
});

test("dashboard metrics and recent users include only the current tenant", async () => {
  const organization = await Organization.create({ name: "North Workspace" });
  const otherOrganization = await Organization.create({ name: "South Workspace" });
  const administrator = await createUser(
    organization._id,
    "admin@north.example",
    "admin"
  );
  await createUser(organization._id, "member-one@north.example");
  await createUser(organization._id, "member-two@north.example");
  await createUser(otherOrganization._id, "admin@south.example", "admin");
  await createUser(otherOrganization._id, "member@south.example");

  const response = await getDashboard(createToken(administrator._id));
  const dashboard = response.body.dashboard;

  assert.equal(response.status, 200);
  assert.deepEqual(dashboard.organization, {
    id: organization._id.toString(),
    name: "North Workspace",
  });
  assert.deepEqual(dashboard.metrics, {
    totalUsers: 3,
    adminCount: 1,
    memberCount: 2,
  });
  assert.equal(dashboard.recentUsers.length, 3);
  assert.ok(dashboard.recentUsers.every((user) => user.email.endsWith("@north.example")));
  assert.ok(dashboard.recentUsers.every((user) => !("passwordHash" in user)));
});

test("dashboard returns at most five recent users in newest-first order", async () => {
  const organization = await Organization.create({ name: "Recent Workspace" });
  const user = await createUser(organization._id, "owner@recent.example", "admin");

  for (let index = 1; index <= 6; index += 1) {
    await createUser(organization._id, `member-${index}@recent.example`);
  }

  const response = await getDashboard(createToken(user._id));
  const recentUsers = response.body.dashboard.recentUsers;

  assert.equal(response.status, 200);
  assert.equal(recentUsers.length, 5);
  assert.deepEqual(
    recentUsers.map((recentUser) => recentUser.email),
    [
      "member-6@recent.example",
      "member-5@recent.example",
      "member-4@recent.example",
      "member-3@recent.example",
      "member-2@recent.example",
    ]
  );
});
