# TenantOS — Production-Style Multi-Tenant B2B SaaS Platform

TenantOS is a full-stack multi-tenant B2B SaaS platform built with **Node.js, Express, MongoDB Atlas (Mongoose ODM), Socket.IO, React, TypeScript, Tailwind CSS, Recharts, and Three.js**.

Multiple independent companies can register their workspaces, verify accounts via 6-digit OTP, invite employees with expiring tokens, manage configurable Role-Based Access Control (RBAC), track subscriptions and quotas, receive live Socket.IO notifications, and inspect immutable audit logs with strict tenant isolation.

---

## 1. System Architecture

```
Browser (React 19 + TypeScript + Three.js 3D Topology + Recharts + Socket.IO Client)
   │
   ├── REST API (/api/*) — Bearer JWT (in-memory) + HttpOnly Refresh Cookie + CSRF Header
   └── WebSockets (/socket.io) — JWT Handshake Auth → Scoped Rooms (tenant:<id>, user:<id>)
           │
           ▼
Express Server (backend/server.ts / backend/src/server/app.ts)
   ├── Helmet Security Headers + Strict CORS + Rate Limiting + NoSQL Sanitizer
   ├── requireAuth (JWT verification + live DB user/tenant status hydration)
   ├── requireTenant (derives tenantId strictly from verified session; blocks cross-tenant spoofing)
   ├── requirePermission / requireSuperAdmin (RBAC + anti-escalation checks)
   └── Modular Routes: auth, tenants, employees, rbac, billing, observability, superadmin
           │
           ▼
Dual-Mode Database Layer (backend/src/server/db/store.ts + backend/src/server/models/schemas.ts)
   ├── Production: MongoDB Atlas via Mongoose ODM (11 indexed collections) when MONGODB_URI is set
   └── Preview/Dev Fallback: Atomic file-backed JSON document store (backend/data/tenantos-db.json)
       preserving full persistence across refreshes and restarts without requiring external Atlas setup
```

### Key Architectural Note
- **MongoDB Atlas + Local Persistence**: All 11 Mongoose models with validation, unique constraints, and compound `tenantId` indexes live in `backend/src/server/models/schemas.ts`. When `MONGODB_URI` is provided in `.env`, TenantOS connects directly to MongoDB Atlas via Mongoose. When `MONGODB_URI` is omitted in local/preview environments, `backend/src/server/db/store.ts` transparently persists all 11 collections to an atomic local file store so the live application works end-to-end immediately.
- **Mock Billing Provider**: Plan upgrades and downgrades use a clearly labeled development **Mock Billing Provider** (`mock_billing`) that enforces real seat/workspace/custom-role quotas and writes audit/history records without processing real financial charges.
- **Email Service**: Uses `nodemailer` SMTP when `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are configured; otherwise returns a development preview OTP/invitation token so verification and onboarding flows can be tested immediately.

---

## 2. Folder Structure

```
├── frontend/
│   ├── index.html
│   ├── vite.config.ts
│   └── src/                         # React pages, components, context, API client, and styles
├── backend/
│   ├── server.ts                    # Express + Socket.IO + Vite server
│   ├── data/tenantos-db.json        # Persistent local development database
│   ├── src/server/                  # API, database, models, middleware, routes, and services
│   └── tests/security.test.ts
├── shared/types.ts                  # Shared TypeScript interfaces
├── package.json                     # Root scripts and dependencies
├── tsconfig.json
├── bun.lock
└── .env.example                     # Environment variable template
```

---

## 3. Database Schema (11 Collections)

1. **`tenants`** — Organization profile, unique `slug`, `ownerId`, `planCode`, `status`.
2. **`users`** — Scoped by `tenantId` (`null` for Super Admin), unique lowercase `email`, `passwordHash` (bcrypt), `roleId`, `isVerified`, `otpHash`/`otpExpiresAt`, `status`.
3. **`roles`** — Compound unique `{ tenantId: 1, slug: 1 }`, hierarchy `level` (10–100), `isSystem`, `permissions[]`.
4. **`permissions`** — Canonical catalog of 14 granular permission keys across 8 modules.
5. **`invitations`** — Tenant-scoped invites with unique `tokenHash` (SHA-256), `expiresAt` (72h), `status`.
6. **`plans`** — `free`, `starter`, `professional`, `enterprise` with numeric limits and feature flags.
7. **`subscriptions`** — Unique per `tenantId`, active `planCode`, `billingCycle`, `expiresAt`, `history[]`.
8. **`auditLogs`** — Compound `{ tenantId: 1, createdAt: -1 }`, actor metadata, sanitized key-value details (never stores secrets/OTPs/passwords).
9. **`notifications`** — Compound `{ tenantId: 1, userId: 1, createdAt: -1 }`, read/unread tracking.
10. **`refreshTokens`** — Hashed refresh tokens with `familyId` for rotation & replay detection.
11. **`tenantSettings`** — Unique per `tenantId`, security policies, webhook URL, and `workspaces[]`.

---

## 4. REST API Endpoints

| Domain | Method & Endpoint | Auth / Permission | Purpose |
| --- | --- | --- | --- |
| Health | `GET /api/health/live` | Public | Liveness probe; confirms the process is running |
| Health | `GET /api/health`, `GET /api/health/ready` | Public | Readiness probe; returns database status and HTTP 503 when unavailable |
| Auth | `POST /api/auth/register-company` | Public (rate limited) | Register company, default roles, owner, issue OTP |
| Auth | `POST /api/auth/verify-email` | Public (rate limited) | Verify 6-digit OTP & activate workspace session |
| Auth | `POST /api/auth/login` | Public (rate limited) | Authenticate with bcrypt & issue JWT + refresh cookie |
| Auth | `POST /api/auth/refresh` | Refresh cookie + CSRF | Rotate refresh token & issue new access token |
| Auth | `POST /api/auth/logout` | Refresh cookie + CSRF | Revoke session & clear refresh cookie |
| Auth | `POST /api/auth/forgot-password` / `reset-password` | Public | 6-digit OTP password recovery |
| Auth | `GET /api/auth/me`, `PATCH /api/auth/profile`, `POST /api/auth/change-password` | Authenticated | Profile & password management |
| Auth | `GET /api/auth/sessions`, `DELETE /api/auth/sessions/:id` | Authenticated | View & revoke active refresh sessions |
| Auth | `POST /api/auth/claim-superadmin` | One-time bootstrap | Claim Super Admin credentials (locks after first use) |
| Tenant | `GET/PATCH /api/tenants/current` | `company:read` / `company:manage` | Read/update company profile |
| Tenant | `PATCH /api/tenants/settings` | `settings:manage` | Update tenant security & notification settings |
| Tenant | `POST/DELETE /api/tenants/workspaces` | `company:manage` | Provision/remove workspace instances (plan quota enforced) |
| Tenant | `GET /api/tenants/dashboard` | `dashboard:view` | Real KPIs, 7-day activity chart, role breakdown |
| Employees | `GET /api/employees` | `employees:read` | Search, filter, paginate tenant employees |
| Employees | `PATCH/DELETE /api/employees/:id` | `employees:manage` | Assign role, suspend/activate, remove employee |
| Invites | `GET/POST/DELETE /api/employees/invitations` | `employees:read` / `employees:invite` | Send/list/revoke expiring invites (seat quota enforced) |
| Invites | `GET /api/employees/invitations/preview`, `POST .../accept` | Public | Validate invite token & onboard employee |
| RBAC | `GET /api/rbac/permissions`, `GET/POST/PATCH/DELETE /api/rbac/roles` | `roles:read` / `roles:manage` | Manage custom roles & permission matrices |
| Billing | `GET /api/billing/plans` | Public | List subscription plan tiers & limits |
| Billing | `GET /api/billing/subscription`, `POST .../change` | `subscription:read` / `subscription:manage` | View usage & upgrade/downgrade (mock billing) |
| Audit | `GET /api/observability/audit-logs` | `audit:read` | Search, filter, paginate tenant audit trail |
| Notify | `GET /api/observability/notifications`, `PATCH .../:id/read`, `POST .../mark-all-read` | `notifications:read` | Manage real-time & historical notifications |
| Platform | `GET /api/superadmin/overview`, `PATCH /api/superadmin/tenants/:id/status` | `platform:superadmin` | Platform-wide analytics & tenant suspension |

---

## 5. Local Setup, Testing & Deployment

### Local Development
```bash
npm install
cp .env.example .env
npm run dev
```

Before starting, generate a stable 32-byte key and set `GOV_PROOF_ENCRYPTION_KEY` in `.env`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Company signup requires a business-license PDF/JPEG/PNG (maximum 5 MB). The company owner verifies their email, then workspace access remains blocked until a Platform Super Admin approves the license. Employee invitation acceptance requires an Aadhaar PDF/JPEG/PNG; the employee stays unable to sign in until their Company Owner reviews it. Documents are encrypted at rest with AES-256-GCM in the private `backend/private-documents/` directory and deleted after approval or rejection. Only the assigned reviewer can download a pending document. Keep the encryption key stable and backed up; losing it makes pending documents unreadable.

Open `http://localhost:3000`.

### Running Automated Security & Multi-Tenant Tests
```bash
npm test
```
Runs `backend/tests/security.test.ts`, verifying unauthenticated rejection, NoSQL injection blocking, OTP verification, refresh token rotation & replay detection, cross-tenant IDOR blocking, subscription quota enforcement, RBAC denial for low-privilege roles, sanitized audit logs, and Super Admin bootstrap lockout.

### Production Build & Deployment
```bash
npm run build
NODE_ENV=production npm start
```

### Production Security Checklist
- Set strong 64-byte random `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in environment secrets.
- Set a stable, randomly generated 32-byte hex `GOV_PROOF_ENCRYPTION_KEY` in environment secrets and restrict access to the private government-proof storage directory.
- Configure `MONGODB_URI` pointing to a dedicated MongoDB Atlas cluster with IP allowlisting.
- Configure real SMTP credentials (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`) so OTP and invitation codes are delivered only via email and never returned in preview responses.
- Set `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` (or complete the one-time Super Admin claim immediately after deployment).
- Set `CORS_ORIGINS` and `APP_URL` to your exact HTTPS production domain.
- Replace the clearly labeled `mock_billing` handler in `backend/src/server/routes/billing.ts` with a real payment provider (e.g. Stripe Checkout + verified webhooks) before charging live customers.
