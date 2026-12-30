# Muster: rules for working in this repo

Muster is a multi-tenant field service management (FSM) app for home service
companies. Each company manages its customers, jobs, employees, and contractors.

## Scope
- API in `/backend`, web app in `/frontend`. The frontend is built one part at
  a time; so far it has the logins, dashboard, calendar, jobs, job notes, photos, quotes, invoices, work requests, checklists, shopping list, equipment, contractor paperwork, exports, search, job history, job problems, job reports, job costs, contractor pay, callbacks, reports, days off, day routes, payment reminders, job crews, customers' places, customer statements, company invitations, the public pages about Muster (`/muster`), help, directions, price list, people, permissions, the
  customers' and contractors' own view of their jobs, and account settings.
- Not now: Stripe payments and the RAG assistant (pgvector). Do not build
  them, and do not make design choices that block them.

## Stack
- Node 24, Express 5, TypeScript (strict, ES modules). Node runs `.ts` files
  directly via type stripping, so only erasable TypeScript syntax is allowed
  (no enums, namespaces, or constructor parameter properties).
- PostgreSQL on Neon, raw SQL with `pg`. No ORM.
- Zod, bcryptjs, jsonwebtoken. Vitest and Supertest for tests.
- Frontend: Next.js (App Router), React, Tailwind CSS, Vitest, react-big-calendar. Read
  `node_modules/next/dist/docs` for the installed version before using an API
  you are unsure of.
- Ask before adding any dependency that is not already in that part's
  `package.json`.

## Tenant isolation (most important)
1. `companyId` comes only from the verified JWT (`req.auth.companyId`).
   Never read it from the body, params, or query. Request schemas never
   accept `company_id` and use strict objects so unknown keys are rejected.
2. Tenant tables are only queried through `tenantQuery(db, companyId, sql, params)`
   in `backend/src/db/tenant.ts`. `$1` is always the companyId; your own values
   start at `$2`. It throws if companyId is missing, if a SELECT/UPDATE/DELETE
   does not filter on `company_id = $1`, or if an INSERT does not set
   `company_id` from `$1`. Repository functions take the db handle and then
   `companyId` as required arguments.
3. Before saving a job, verify its customer, contractor, and employee belong
   to the same company with `belongsToCompany`, inside the same transaction. Missing or foreign
   references return 422 `INVALID_REFERENCE`, identical in both cases.
4. Another company's records return 404, exactly like missing records.
   The only queries allowed outside `tenantQuery` are the four
   pre-authentication lookups in `modules/auth/auth.repo.ts` (user by
   globally unique email; refresh token, password reset token, and new login
   email by globally unique hash), the private link lookups in `modules/public/public.repo.ts`
   (by globally unique hash, or a request link's unique code), `modules/company-requests` (see Auth),
   `src/db/operator.ts`, and reading, creating, or changing the
   `companies` row itself.
5. The database backs this up: tenant tables have `UNIQUE (company_id, id)`
   and cross-table references use composite foreign keys that include
   `company_id`.
6. Every new endpoint gets a cross-tenant test (read, update, delete, and
   reference where applicable).

## API conventions
- Success: `{ success: true, data }`. Failure: `{ success: false, error: { code, message, details? } }`.
- Lists: `data: { items, pagination: { page, pageSize, total, totalPages } }`.
- JSON is camelCase; the database is snake_case. Repositories map between them.
- A person's name is `firstName` and `lastName`, plus an optional `businessName` for customers
  and contractors. A contractor is always a person and is shown as one; a customer may be only
  a business. `name` is a generated column for showing: never write or split it. Use `src/lib/names.ts`.
- Validate all input with Zod. The central error handler never leaks
  internal errors; unknown errors become a generic 500.
- 403 for an action a role can never perform; 404 for records outside the
  caller's scope.

## Auth
- Access token: HS256 JWT (15 min) with `sub`, `cid` (company), `role`,
  sent as `Authorization: Bearer`. Only `authenticate` reads it; handlers
  use `getAuth(req)`.
- Refresh token: opaque, stored as a SHA-256 hash, sent only in the
  `muster_rt` httpOnly cookie (path `/auth`). It rotates on every refresh;
  reusing a rotated or revoked token revokes all of that user's sessions.
  Exception: a token rotated under 10 seconds ago still works while its
  session is alive, for browsers that reload mid-refresh. Never restart that
  window. Logout revokes the whole token family.
- Deactivating an employee or contractor (`isActive: false`) revokes their
  refresh tokens. Login then returns 401 `ACCOUNT_DISABLED`, checked only
  after the password is verified. Refresh also checks it, to catch a login
  that raced with the deactivation.
- Passwords are only stored as bcrypt hashes. Never store, log, or return one,
  and never add a way to view an existing password.
- Change a password or login email only through `modules/auth/credentials.ts`,
  after `lockUser` in the same transaction. It cancels reset links and deletes
  (not revokes) the user's refresh tokens, so an old device cannot end the new
  session. Login and refresh take the same lock, always before the token row.
- Companies join by invitation only (`modules/company-requests`). `/auth/register` needs an invitation's
  token, and the owner's email is the one that was invited: never accept another. Store only the hash.
- An operator (`users.is_operator`) runs Muster and only sees who asks to join, never another company's
  records. Set it only with `npm run operator`, never through the API. Check it in the database on every
  call, and answer everyone else as if the address did not exist. Its emails hold nothing that was typed.
- Password reset links are single use, last 1 hour, and are limited to 3 per
  person per hour. `/auth/forgot-password` must answer identically, and before
  doing any work, whether or not the email exists.
- Changing your own login email only sends a link to the new address (`email_changes`: single use, 1 hour, 3 per
  hour). `/auth/confirm-email` needs the password too, so a link sent to a mistyped address is worth nothing.
- Owners manage other people's logins under `/users/:id`, never an owner's. A
  customer or contractor without a login gets one at `/<people>/:id/login`.
- Send email only through `mailer` in `src/lib/email.ts`. Never put names or
  other user-chosen text in an email. One exception: emails to customers name the
  company, through `safeCompanyName`, and count towards the limits in
  `src/lib/customer-emails.ts`. Tests never send real email.
- Customer and contractor `notes` are internal: never return them to a
  caller with "own" scope, and never include them in search.
- Job notes are hidden by default. Customers see only `visible_to_customer`
  notes and contractors only `visible_to_contractor` ones, on their own jobs.
  Filter in SQL so totals do not reveal hidden notes.
- A job that repeats gets its next one from `createNext` when it is completed or cancelled, in
  the same transaction, and only once (`next_job_id`). There is no scheduler: it would keep Neon awake.
- Emails about a visit are sent only when someone asks (`POST /jobs/:id/email`), hold only the time
  and the company's name, and never show the sender the customer's address.
- A job's report (`modules/job-reports`) shows the customer only what was shared with them, through a private
  link: no ids, prices, checklists, problems, or names. Reopening the job or changing its customer ends the link.
- Problems on jobs (`modules/job-problems`): customers never learn that they exist, contractors see only
  what they reported, and the email holds only a link.
- Photos: pictures are in a private R2 bucket, reached only through `src/lib/photo-storage.ts`.
  Send them through the API after an access check; never give out an R2 address or make the
  bucket public. A customer never sees a profile photo, or learns that one exists, and sees a
  job photo only when `visible_to_customer`. A contractor sees profile photos only when attached
  to their job. After deleting photos, call `removePhotoFiles` once committed. Tests never reach R2.
- Never return a job's `amountCents` to a contractor. About the people on their
  own jobs, a contractor gets only the customer's name and what is switched on for
  contractors, and a customer only the names of the assigned employee and contractor.
- Owners and admins choose which parts of a customer (phone, email, address, notes)
  employees and contractors see, in `modules/customer-access`. Any answer with a
  customer's details goes through `customerAccessOf`: leave out hidden parts, never search
  them. Contractors never get notes.
- An admin is an employee with the role `admin`: everything an owner can do except change
  or delete employees, other people's logins, the company's settings, and choosing admins.
- Only owners and admins add customers, contractors, and employees.
- Invoices are for owners and admins. Customers see only their own, never a draft; employees
  and contractors none. Only drafts can be deleted; a sent invoice is voided. The
  server works out all totals and numbers; never accept them from a request.
- The price list (`modules/price-list`) is for owners and admins. Invoices and quotes copy
  from it and never link to it. Entries are taken off the list, never deleted.
- Checklists (`modules/checklists`) are copied onto jobs and never linked. Contractors only tick
  steps on their own jobs. Customers never learn that checklists exist.
- Parts to get (`modules/supplies`) are for staff only and hold no prices. They are not job costs, and names
  from the price list are copied, never linked.
- Equipment (`modules/equipment`) is linked to jobs in `job_equipment`, and a contractor sees only
  what is linked to their own jobs. Contractors and customers never get its `notes`. A job that
  changes customer loses its links.
- Contractor papers (`modules/papers`) are for owners and admins; contractors see their own at
  `/my/papers`, and employees get only `expiries`. Never store a W-9 or a Social Security
  number: a W-9 is only the day it was received. Remove a file with `removeFiles` once committed.
- Every export (`modules/exports`) is for owners and admins and goes through `src/lib/csv.ts`,
  which stops a spreadsheet from running what people typed.
- What the dashboard counts is defined once, in `modules/jobs/jobs.views.ts`, so every card opens
  a list with the same number.
- Every change to a job goes into its history (`jobs.history.ts`), in the same transaction. Only
  staff read it. A new way to create or change a job must record it too.
- Job costs and profit (`modules/job-costs`) are for owners and admins only. Never put them in the
  history, a job's own answer, or anything else that employees, contractors, or customers get, except
  a contractor's own pay.
- Contractor pay (`modules/contractor-pay`) is a job cost with a `contractor_id`, so profit counts it once. It is
  for owners and admins; contractors see their own at `/my/pay`, never the cost's description or the customer.
  Muster only keeps track of it and moves no money. What was paid is locked until it is marked as not paid.
- A callback (`jobs.callback_of`) goes back to a job of the same customer that is no callback itself. Only staff
  learn that a job is one. Its report shows costs, so it is for owners and admins.
- Reports (`modules/reports`) are for owners and admins: profit has the same permission as job costs, and
  the others the same as exports.
- Days off (`modules/days-off`) never store a reason. Owners and admins change them, employees see
  them, and contractors and customers do not. They warn, and never block a job.
- Routes (`modules/routes`) save only an order, never a time, and get their jobs from the jobs service, so
  hidden parts stay hidden. Never send an address to a map service.
- Payment reminders and quote follow-ups are sent only when someone asks (`/invoices/:id/remind`,
  `/quotes/:id/remind`), never by themselves.
- A job has a main employee and contractor, and everyone else in `job_crew`. Any check of who is on
  a job must look at both. Contractors in the crew count as on the job; they never learn who else is.
- Every customer has a main place (`modules/places`), added by a database trigger, whose address is the
  customer's own. Never store it twice. A job's `service_address` is a copy; correct one through
  `followAddress`. Check a `placeId` with `choosePlace`. Customers never get the person to call or how to
  get in, and contractors only for their own jobs. Employees get places only when they may see addresses.
- Statements (`modules/statements`) are for owners and admins, and their emails hold no links.
- `modules/search` only calls the lists' own services, for lists the caller may see in full.
- Quotes follow the same access rules as invoices, and customers may also accept or
  decline their own. Accepting creates the job in the same transaction and must name
  the `revision` that was seen. Never copy a price or the message into the job's
  description: contractors read it.
- Work requests are for owners and admins; customers see and send their own. The public link's
  code (`companies.request_code`) is public on purpose, so it is not hashed. Whoever sends a
  request is never emailed, and the email to the company holds nothing they typed. Keep the
  limits in `modules/work-requests` and the hidden `website` field.
- A private link shows one invoice, quote, or job report without a login. Store only the hash, take the
  token from the request body, and return no ids or internal fields.
- Permissions live in `src/auth/permissions.ts` and are mirrored in
  `tests/permissions.test.ts`. Change both together, with the owner's approval.

## Frontend
- Call the API only through `src/lib/api.ts`. The access token stays in memory:
  never put a token in browser storage, a URL, or a log.
- Any call that changes the refresh cookie runs under the lock in `api.ts`.
- Pages may hide what a role cannot do, but the API enforces it.
- Reuse the components in `src/components`. Look: charcoal header and side menu, white
  pages, orange buttons with dark text. Every page must work at phone width.
- The public pages (`/muster`) say only what the app really does, and show pictures of demo companies only.
  Plans and prices (`src/lib/plans.ts`) are placeholders: nothing is charged or limited by them.
- The privacy page and the terms (`/muster/privacy`, `/muster/terms`) must stay true: when what is stored, who sees
  it, or a service that holds it changes, change them and their date. Help (`src/lib/help.ts`) names real buttons:
  change both together.
- Staff get the side menu (`src/lib/menu.ts`); customers and contractors a top menu.

## Database
- Plain SQL migrations in `backend/migrations`, numbered `NNNN_name.sql`,
  applied in order by `npm run migrate`. Never edit an applied migration;
  add a new one.
- UUID primary keys (`gen_random_uuid()`), `timestamptz` timestamps.
- The seed script must refuse to run in production.

## Docs
- When an endpoint, environment variable, error code, or permission changes,
  update `README.md` in the same commit.

## Going live
- `render.yaml` and `DEPLOY.md` describe the live setup; pushing to `main`
  deploys it. Update both when a production setting changes.
- Hosts poll `/health/live`, which must never query the database: that would
  keep Neon awake all month and use up its allowance.

## Tests
- Tests use a separate database from `TEST_DATABASE_URL`, never the dev
  database. Test files share it and truncate it, so never run two test runs
  at once. The test setup refuses to run unless it differs from
  `DATABASE_URL` and its database name contains "test".
- Cover auth flow, CRUD, validation, permissions, and cross-tenant access.
- After each change: `npm run typecheck` and `npm test` in the part you changed,
  and `npm run build` in `/frontend`.

## Working agreements
- Never commit secrets. Only `.env.example` is committed.
- No emojis in any files or anywhere in the app.
- Work directly on `main`, with no feature branches or pull requests. Every push deploys, so push
  only after tests, typecheck, and the frontend build pass. Never force push.
