# TenantOS backend

Express 5 REST API using MongoDB through Mongoose, bcrypt password hashing, and JWT bearer authentication.

## Requirements and local setup

- Node.js 20 or newer
- MongoDB (local or Atlas)

From `Backend`:

```powershell
npm ci
Copy-Item .env.example .env
```

Set `MONGODB_URI` and replace `JWT_SECRET` in `.env`. The secret must contain at least 32 characters; generate one with:

```powershell
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Start the API with `npm run dev`. By default it listens at `http://localhost:5000` and allows the Vite origin `http://localhost:5173`. Set `CLIENT_ORIGIN` if the client uses a different origin. Never commit `.env` or expose server secrets or the MongoDB URI to the browser.

## Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | No | `5000` | HTTP port |
| `NODE_ENV` | No | `development` | Runtime environment |
| `MONGODB_URI` | Yes | — | MongoDB connection string |
| `JWT_SECRET` | Yes | — | Signing secret, minimum 32 characters |
| `JWT_EXPIRES_IN` | No | `1h` | JWT lifetime accepted by `jsonwebtoken` |
| `CLIENT_ORIGIN` | No | `http://localhost:5173` | Allowed browser origin |

## Authentication and authorization

Send authenticated requests with `Authorization: Bearer <token>`. JWTs contain the user ID as `sub`; authentication reloads the user from MongoDB, so the trusted role and organization come from the current database record rather than client-supplied claims. Password hashes are excluded from normal queries and public responses.

The only roles in the current `User` schema are `admin` and `member`. Public registration creates a new organization and its first `admin`; any submitted role is ignored. Only an authenticated organization admin can create members, and the server assigns `member` (requesting a role is rejected). Organization update and member-management endpoints require `admin`.

## API endpoints

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /api/health` | Public | Health status |
| `POST /api/auth/register` | Public | Create an organization and its first admin; returns `201` and `{ message, token, user }` |
| `POST /api/auth/login` | Public, rate-limited | Verify credentials; returns `200` and `{ message, token, user }` |
| `GET /api/auth/me` | Authenticated | Return the current public profile |
| `PATCH /api/auth/me` | Authenticated | Update only `{ "fullName": "..." }` on the current profile |
| `GET /api/organizations/:organizationId` | Authenticated, own organization | Read own organization |
| `PATCH /api/organizations/:organizationId` | Own organization admin | Update only `{ "name": "..." }` |
| `GET /api/organizations/:organizationId/members` | Own organization admin | List members without password hashes |
| `POST /api/organizations/:organizationId/members` | Own organization admin | Create a member from `{ fullName, email, password }`; role is server-assigned |
| `GET /api/dashboard` | Authenticated | Return the current tenant's summary and recent users |

Organization routes compare the requested ID with the authenticated user's database-backed `organizationId`. A different tenant receives `403`, and organization writes query by the authenticated organization ID. Invalid input returns `400`, missing or invalid credentials return `401`, and insufficient role or cross-tenant access returns `403`.

### Register request

```json
{
  "fullName": "Jane Smith",
  "organizationName": "Acme Inc.",
  "email": "jane@example.com",
  "password": "a-password-with-8-or-more-characters"
}
```

### Create member request

```json
{
  "fullName": "Jordan Lee",
  "email": "jordan@example.com",
  "password": "a-password-with-8-or-more-characters"
}
```

## Tests

`npm run check` syntax-checks the backend source. `npm test` runs HTTP integration tests against MongoDB and drops its generated, isolated test database at completion. The URI must use the dedicated `tenantos_member4_test` database name; the test runner appends a random suffix before connecting, so the configured base database is not cleared.

```powershell
$env:MONGODB_TEST_URI = "mongodb://127.0.0.1:27017/tenantos_member4_test"
npm test
```

The importable Postman collection is in [`docs/member-4/TenantOS-Member-4.postman_collection.json`](../docs/member-4/TenantOS-Member-4.postman_collection.json). See [`docs/member-4/README.md`](../docs/member-4/README.md) for verified test results and limitations.

### `GET /api/dashboard`

Requires `Authorization: Bearer <token>`. Returns the authenticated user's organization name, tenant-scoped user counts, and up to five most recently joined users. Tenant scope is derived from the verified user's database record; the request cannot select a different organization.

```json
{
  "dashboard": {
    "organization": { "id": "organization-id", "name": "Acme Inc." },
    "metrics": { "totalUsers": 8, "adminCount": 2, "memberCount": 6 },
    "recentUsers": [
      {
        "id": "user-id",
        "fullName": "Jordan Lee",
        "email": "jordan@example.com",
        "role": "member",
        "joinedAt": "2026-12-21T12:00:00.000Z"
      }
    ]
  }
}
```

The dashboard endpoint uses the authenticated user's database-backed organization ID and does not accept a tenant ID from the request. Integration tests verify authentication, tenant isolation, response fields, and the five-user limit.
