# Muster

Multi-tenant field service management API for home service companies.

- `backend/`: Express 5 + TypeScript + PostgreSQL (Neon) API
- `frontend/`: placeholder (Next.js later)

## Setup

Requirements: Node 24+, a Neon project with two databases or branches
(dev and test).

```sh
cd backend
npm install
cp .env.example .env    # then fill in the values
npm run migrate         # apply migrations to DATABASE_URL
npm run seed            # optional: 2 demo companies (password Password123!)
npm run dev             # http://localhost:4000/health
```

## Scripts (in `backend/`)

| Script | Purpose |
|---|---|
| `npm run dev` | Run the API with watch mode |
| `npm run build` / `npm start` | Compile to `dist/` and run it |
| `npm run migrate` | Apply pending SQL migrations in `migrations/` |
| `npm run seed` | Seed demo data into an empty dev database (`-- --reset` wipes first; refuses in production) |
| `npm run typecheck` | Type check with `tsc --noEmit` |
| `npm test` | Run the test suite against `TEST_DATABASE_URL` |

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | /health | Liveness and database check |
| POST | /auth/register | Create a company and its owner; returns an access token and sets the refresh cookie |
| POST | /auth/login | Log in; returns an access token and sets the refresh cookie |
| POST | /auth/refresh | Rotate the refresh cookie and return a new access token |
| POST | /auth/logout | Revoke the refresh token and clear the cookie |
| GET | /auth/me | Current user, company, and linked employee/contractor/customer profile |

Auth endpoints except `/auth/me` are rate limited per IP. Authenticated
requests send `Authorization: Bearer <accessToken>`. Browser clients must
send credentials (`fetch(..., { credentials: 'include' })`) so the refresh
cookie travels with `/auth/refresh` and `/auth/logout`.

The full endpoint list will be completed as the API is built.
