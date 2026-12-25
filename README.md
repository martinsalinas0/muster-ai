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
| GET | /customers | List customers (`page`, `pageSize` up to 100, `search`) |
| POST | /customers | Create a customer; optional `account: { email, password }` creates a customer login |
| GET | /customers/:id | Get a customer |
| PATCH | /customers/:id | Update a customer (any subset of fields; `null` clears a field) |
| DELETE | /customers/:id | Delete a customer and its login (409 if it has jobs) |
| GET | /employees | List employees (`page`, `pageSize`, `search`, `isActive=true\|false`) |
| POST | /employees | Create an employee and their login (`name`, `email`, `password` required) |
| GET | /employees/:id | Get an employee |
| PATCH | /employees/:id | Update `name`, `phone`, `jobTitle`, or `isActive` |
| DELETE | /employees/:id | Delete an employee and their login; their jobs become unassigned |
| GET | /contractors | List contractors (`page`, `pageSize`, `search`, `isActive=true\|false`) |
| POST | /contractors | Create a contractor (`name`, `email` required); optional `account: { email, password }` creates a contractor login |
| GET | /contractors/:id | Get a contractor |
| PATCH | /contractors/:id | Update a contractor, including `isActive` |
| DELETE | /contractors/:id | Delete a contractor and their login; their jobs keep no contractor |
| GET | /jobs | List jobs (`page`, `pageSize`, `search`, `status`, `customerId`, `contractorId`, `assignedEmployeeId`) |
| POST | /jobs | Create a job (`customerId`, `title` required) |
| GET | /jobs/:id | Get a job |
| PATCH | /jobs/:id | Update a job; contractors may send only `status`, on jobs assigned to them |
| DELETE | /jobs/:id | Delete a job and its notes |
| GET | /jobs/:jobId/notes | List a job's notes (`page`, `pageSize`) |
| POST | /jobs/:jobId/notes | Add a note (`body` required; optional `visibleToCustomer`, `visibleToContractor`) |
| PATCH | /jobs/:jobId/notes/:noteId | Edit a note or change who can see it |
| DELETE | /jobs/:jobId/notes/:noteId | Delete a note |

List responses: `data: { items, pagination: { page, pageSize, total, totalPages } }`, newest first.

Customer and contractor `notes` are internal: owners and employees see them,
but the field is omitted when a customer or contractor reads their own record.

Job statuses are `new`, `scheduled`, `in_progress`, `completed`, and
`cancelled`. `completedAt` is set by the server when a job is completed and
cleared when it is reopened. Dates are ISO 8601 with a timezone. A job that
refers to a customer, contractor, or employee that does not exist in the
company is refused with 422 `INVALID_REFERENCE`.

Customers and contractors see only their own jobs. `amountCents` is omitted for
contractors. Job notes are internal until shared: a customer or contractor sees
only the notes marked visible to them.

Contractor emails are unique within a company. Login emails are unique across
all companies.

Setting `isActive: false` on an employee or contractor ends their sessions and
blocks new ones: login returns 401 `ACCOUNT_DISABLED`, and refresh returns 401
because their refresh tokens are revoked. An access token already issued keeps working until it expires (15 minutes at most).

Auth endpoints except `/auth/me` are rate limited per IP. Authenticated
requests send `Authorization: Bearer <accessToken>`. Browser clients must
send credentials (`fetch(..., { credentials: 'include' })`) so the refresh
cookie travels with `/auth/refresh` and `/auth/logout`.

The full endpoint list will be completed as the API is built.
