# TenantOS client

React 19 and Vite frontend. The sign-in and create-account forms call the backend's `/api/auth/login` and `/api/auth/register` endpoints. The returned token and current user are held in React state and sent with authenticated API requests; the token is intentionally not persisted in browser storage, so a page reload requires signing in again.

Signed-in users can update their display name from **Settings** in the dashboard. Email, organization, and role remain read-only in the profile form.

## Run locally

Start the backend and MongoDB using the instructions in [`Backend/README.md`](../Backend/README.md). Then, from `client`:

```powershell
npm ci
npm run dev
```

The default API base is `http://localhost:5000/api`. Copy `.env.example` to `.env.local` to set `VITE_API_URL` before starting/building the client. The matching backend `CLIENT_ORIGIN` must allow the client origin.

## Verification

```powershell
npm run lint
npm run build
```

The dashboard profile uses the authenticated user's name and role. Dashboard metrics and sample member rows are presentation placeholders; they are not loaded from the API.
