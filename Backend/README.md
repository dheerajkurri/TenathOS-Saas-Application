# TenantOS backend

Express REST API for TenantOS, using MongoDB through Mongoose and JWT bearer authentication.

## Requirements

- Node.js 20 or newer
- A MongoDB Atlas connection string (or a local MongoDB instance)

## Run locally

From the `Backend` directory:

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` and set `MONGODB_URI` to your MongoDB connection string. Replace `JWT_SECRET` with a random value of at least 32 characters. To generate one with Node:

```powershell
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Then start the API:

```powershell
npm run dev
```

The API listens on `http://localhost:5000`. The Vite development origin defaults to `http://localhost:5173`; change `CLIENT_ORIGIN` if your frontend uses another origin. Never commit `.env` or expose the MongoDB URI in frontend code.

## Endpoints

### `POST /api/auth/register`

Creates an organization and its first administrator. JSON body:

```json
{
  "fullName": "Jane Smith",
  "organizationName": "Acme Inc.",
  "email": "jane@example.com",
  "password": "a-password-with-8-or-more-characters"
}
```

Returns `201` with `{ "message", "token", "user" }`.

### `POST /api/auth/login`

JSON body: `{ "email": "jane@example.com", "password": "..." }`. Returns `200` with `{ "message", "token", "user" }`.

### `GET /api/auth/me`

Requires `Authorization: Bearer <token>`. Returns the authenticated user's public profile.

### `GET /api/health`

Returns `{ "status": "ok" }` when the API is running.

JWTs expire according to `JWT_EXPIRES_IN` (one hour by default). Passwords are hashed before storage. User records reference an organization so application data can be scoped to the authenticated user's `organizationId`.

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

## Dashboard API tests

The integration tests use a generated database name under the dedicated `tenantos_member4_test` database prefix and remove only that generated database.

```powershell
$env:MONGODB_TEST_URI = "mongodb://127.0.0.1:27017/tenantos_member4_test"
npm run check
npm test
```
