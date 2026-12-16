# Member 4 — Authentication, Integration, and Testing

## Scope and source audit

The existing backend was already an Express 5/Mongoose API. Source inspection verified bcryptjs password hashing (12 rounds), a hidden `passwordHash`, JWT signing with a configured secret and expiry, email uniqueness, a `User` role enum containing `admin` and `member`, organization references on users, login throttling, and authenticated `GET /api/auth/me`. Registration created an organization and its first admin. Authentication reloaded the current user from MongoDB rather than trusting role or tenant claims from the token.

The frontend auth form previously displayed placeholder submission messages and did not call the API; the dashboard used a hard-coded profile. There were no API tests, organization management routes, or authorization middleware. The root and backend documentation described functionality beyond the routes that existed at that point.

## Work completed

- Added organization-scoped read/update endpoints and admin-only member listing/creation, using the existing organization and user schema.
- Added role and organization access middleware. Tenant IDs are matched against the authenticated user's database-backed organization ID; updates are queried by that trusted ID.
- Member creation hashes passwords and always assigns `member`; callers cannot supply a role. Public registration continues to create the first organization admin and ignores a supplied role.
- Hardened auth body handling and bearer-token parsing, preserving `400` for invalid input and `401` for missing, invalid, malformed, or expired tokens.
- Connected login/registration UI to the backend and verified the returned JWT with `/api/auth/me`. The session is held in React memory and dropped on sign-out; the dashboard profile now displays the authenticated user's name and role.
- Replaced landing-page claims and login choices that did not match the implemented Express/MongoDB stack and `admin`/`member` roles.
- Added real HTTP integration tests using a randomly suffixed MongoDB test database, an importable Postman collection, setup/API documentation, and a first-review slide outline.

## API summary

Use `Authorization: Bearer <token>` for protected routes.

| Method and path | Expected access/result |
| --- | --- |
| `POST /api/auth/register` | Public; `201` with the first admin, organization ID, and JWT |
| `POST /api/auth/login` | Public and rate-limited; `200` with public user and JWT, `401` for incorrect credentials |
| `GET /api/auth/me` | Authenticated; `200` public profile, `401` for absent/invalid/expired token |
| `GET /api/organizations/:organizationId` | Authenticated own tenant; `403` for another tenant |
| `PATCH /api/organizations/:organizationId` | Own-tenant admin; only organization `name` can be updated |
| `GET /api/organizations/:organizationId/members` | Own-tenant admin only |
| `POST /api/organizations/:organizationId/members` | Own-tenant admin only; server assigns `member` |

`400` indicates invalid input, `401` unauthenticated/invalid token, `403` denied role or tenant, and `409` duplicate account. The only roles are the model's `admin` and `member`; there is no global super-admin role.

## Configuration and running

Backend setup, environment variables, API payloads, and full test commands are documented in [`Backend/README.md`](../../Backend/README.md). Frontend setup and its `VITE_API_URL` setting are in [`client/README.md`](../../client/README.md). The root [`README.md`](../../README.md) has the repository overview and current implementation status.

To run tests locally against MongoDB:

```powershell
Push-Location Backend
$env:MONGODB_TEST_URI = "mongodb://127.0.0.1:27017/tenantos_member4_test"
npm test
Pop-Location
```

The test runner requires the configured URI to name the dedicated `tenantos_member4_test` database. It appends a random suffix and drops only that generated database at the end.

## Test results

Executed on 2026-12-16 against the local MongoDB service:

| Check | Expected | Actual |
| --- | --- | --- |
| `Backend`: `npm run check` | All backend source syntax checks succeed | Passed |
| `Backend`: `npm test` | Auth, RBAC, and tenant integration checks pass | **11 passed, 0 failed, 0 skipped** |
| `client`: `npm run lint` | No lint errors | Passed |
| `client`: `npm run build` | Production bundle created | Passed (Vite 8.4.2) |
| Browser smoke test | Register, dashboard profile, sign out, then log in | Passed; admin profile displayed from API |
| Landing-page claim check | Show only implemented roles/stack | Passed; no super-admin or Socket.IO claim |
| Postman collection JSON parse | Importable JSON, all requests present | Passed; 18 requests |
| `git diff --check` | No whitespace errors | Passed |

The HTTP suite covers valid/invalid registration, duplicate registration, role spoof attempts, valid/invalid login, missing/malformed/invalid/expired JWTs, protected profile access, hash exclusion, allowed/denied admin/member operations, organization read/write scope, cross-tenant read/write denial, and duplicate member creation. The Postman collection includes response assertions for its API requests; it was parsed for JSON validity but was not run against a separate live backend.

## Postman usage

Import [`TenantOS-Member-4.postman_collection.json`](TenantOS-Member-4.postman_collection.json) into Postman and run requests in order against a local API at `http://localhost:5000`. The collection creates uniquely named users each run and stores the admin/member JWTs and organization IDs in collection variables. Use a disposable development database: registration and member creation persist records, and the API has no delete endpoint.

The Postman requests assert the expected HTTP status and selected response fields. Expired-token and some detailed database assertions are covered by the automated Node test suite because Postman does not have the server's private signing key.

## Known limitations

- The dashboard's counts and sample member rows are placeholders, not API-backed data.
- Browser sessions are memory-only; a page reload requires login. There is no refresh-token or server-side revocation endpoint.
- Member creation is direct admin provisioning, not an invitation/activation workflow.
- Login is rate-limited; registration does not currently have a rate limiter.
- Production HTTPS, deployment configuration, and global platform administration are outside the current implementation.

## Review presentation

Use [`presentation-outline.md`](presentation-outline.md) for a concise five-slide walkthrough. It is intentionally an outline rather than a claim that a finished PowerPoint file exists.
