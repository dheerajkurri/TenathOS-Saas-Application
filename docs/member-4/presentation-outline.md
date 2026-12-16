# Member 4 — Authentication, Integration, and Testing

## Slide 1 — Responsibility and verified baseline

- Member 4 scope: authentication, frontend/API integration, authorization checks, tenant boundaries, and QA evidence.
- The backend already used Express, Mongoose, bcryptjs, JWT, a `User` role enum (`admin`/`member`), and user `organizationId`.
- Before this work, registration created an organization and first admin, login issued a bearer token, and `/api/auth/me` loaded the current user from MongoDB.
- The frontend authentication form was a placeholder and the dashboard profile was hard-coded.

## Slide 2 — End-to-end authentication

- Register an organization admin or sign in with email/password.
- Passwords are bcrypt-hashed; hashes are not included in public responses.
- JWTs expire according to server configuration; protected requests reload the user and role from MongoDB.
- The browser keeps the token in React memory and clears it on sign-out.

## Slide 3 — Role and tenant boundaries

- The schema has `admin` and `member`; registration cannot choose a role.
- Admins can update their own organization and manage its members; the API assigns new members the `member` role.
- Organization endpoints enforce the authenticated user's organization ID for reads and writes.
- A different tenant receives `403`; role checks return `403`; missing/invalid/expired tokens return `401`.

## Slide 4 — QA evidence

- `npm test`: HTTP integration tests run against an isolated, temporary MongoDB database.
- Coverage includes input validation, duplicate registration, successful/failed login, token failures, password-hash exclusion, admin/member access, role assignment attempts, and cross-tenant reads/writes.
- `npm run check`, client lint, and client production build are run as part of the review.
- Insert the exact command results from [`README.md`](README.md) before presenting.

## Slide 5 — Demo and current limitations

1. Register an organization admin, then sign out and log in.
2. Use the Postman collection to read/update the own organization and create a member.
3. Try member admin actions and a request using another organization's ID; expect `403`.
4. Explain that dashboard counts/member rows are still placeholders and that browser sessions are memory-only.

## Speaker note

Describe only behaviors verified in source and the recorded test output. The project does not yet include invitations, refresh tokens, persistent browser sessions, a global super-admin role, or live dashboard metrics.
