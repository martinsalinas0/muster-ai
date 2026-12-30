# Muster

Multi-tenant field service management app for home service companies.

- `backend/`: Express 5 + TypeScript + PostgreSQL (Neon) API
- `frontend/`: Next.js web app for owners, admins, employees, contractors, and customers, and the public
  pages about Muster. `frontend/README.md` lists every page

It covers customers and their places, jobs, the calendar and day routes, quotes, invoices, work requests,
checklists, parts to get, equipment, photos, contractors' paperwork, days off, job costs, reports, and
exports. Payments are recorded by hand: Muster does not charge cards.

## Setup

Requirements: Node 24+, a Neon project with two databases or branches
(dev and test). When creating a Neon branch, turn off automatic expiry: an expired
branch is deleted along with its data. Email (Resend) and photos (Cloudflare R2) are
optional in development.

```sh
cd backend
npm install
cp .env.example .env    # then fill in the values
npm run migrate         # apply migrations to DATABASE_URL
npm run seed            # optional: 2 demo companies (password Password123!)
npm run dev             # http://localhost:4000/health
```

Then, in a second terminal:

```sh
cd frontend
npm install
npm run dev             # http://localhost:3000
```

To put it online, see `DEPLOY.md`.

## Environment variables

Set these in `backend/.env` (never committed). See `backend/.env.example`.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | yes | | PostgreSQL connection string; use Neon's direct (non-pooled) URL for migrations |
| `TEST_DATABASE_URL` | for tests | | Separate database whose name contains `test`; **tests erase everything in it** |
| `JWT_ACCESS_SECRET` | yes | | Random string of at least 32 characters |
| `CORS_ORIGINS` | in production | `http://localhost:3000` | Comma-separated browser origins allowed to call the API |
| `APP_URL` | in production | `http://localhost:3000` | Address of the frontend, used in the links in emails; must be `https` in production |
| `RESEND_API_KEY` | in production | | Resend API key; without one, development prints emails to the terminal |
| `EMAIL_FROM` | with a Resend key | | Sender, for example `Muster <no-reply@example.com>`, on a domain verified in Resend |
| `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | for photos | | A private Cloudflare R2 bucket and a token with Object Read & Write on it alone; set all four or none |
| `NODE_ENV` | in production | `development` | Set to `production` when deployed: makes the refresh cookie HTTPS-only and blocks the seed script |
| `PORT` | no | `4000` | Port to listen on |
| `TRUST_PROXY` | behind a proxy | `0` | Number of reverse proxies in front of the API, so rate limits see the real client IP |
| `ACCESS_TOKEN_TTL_SECONDS` | no | `900` | Access token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | no | `30` | Refresh token lifetime |
| `BCRYPT_COST` | no | `12` | Password hashing cost |
| `AUTH_RATE_LIMIT_MAX` | no | `20` | Login, sign-up, and password requests allowed per IP per window |
| `REFRESH_RATE_LIMIT_MAX` | no | `300` | Refresh and logout requests allowed per IP per window, and, counted apart, requests to `/public` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | no | `900000` | Rate limit window |

The frontend has one, set in `frontend/.env.local`: `NEXT_PUBLIC_API_URL`, the
address of the API (default `http://localhost:4000`). Set it before building.

## Scripts (in `backend/`)

| Script | Purpose |
|---|---|
| `npm run dev` | Run the API with watch mode |
| `npm run build` / `npm start` | Compile to `dist/` and run it (`npm start` does not read `.env`; set the variables in the environment) |
| `npm run migrate` | Apply pending SQL migrations in `migrations/` |
| `npm run operator -- <email>` | Let an owner's login see and answer the companies asking to join (`--remove` takes it away). While there are no companies, it prints the link to set up the first |
| `npm run seed` | Seed demo data into an empty dev database (`-- --reset` wipes first; refuses in production) |
| `npm run typecheck` | Type check with `tsc --noEmit` |
| `npm test` | Run the test suite against `TEST_DATABASE_URL` |

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | /health | Check that the API and its database work |
| GET | /health/live | Check that the API is running; does not wake the database, so hosts can poll it |
| POST | /auth/register | Create a company and its owner from an invitation (`token`, `companyName`, `firstName`, `lastName`, `password`); the login email is the one that was invited; returns an access token and sets the refresh cookie |
| POST | /auth/login | Log in; returns an access token and sets the refresh cookie |
| POST | /auth/refresh | Rotate the refresh cookie and return a new access token |
| POST | /auth/logout | End this session and clear the cookie |
| POST | /auth/forgot-password | Email a reset link (`email`); always gives the same answer |
| POST | /auth/reset-password | Set a new password with the `token` from a reset link (`token`, `password`) |
| POST | /auth/change-password | Change your own password (`currentPassword`, `newPassword`); returns a new session |
| POST | /auth/change-email | Ask to change your own login email (`currentPassword`, `email`); emails a link to the new address and changes nothing yet; 429 above 3 links an hour |
| POST | /auth/confirm-email | Make it the login email with the `token` from that link and the current password (`token`, `password`); ends every session |
| GET | /auth/me | Current user, company, and linked employee/contractor/customer profile |
| PATCH | /auth/me | Change your own name (`firstName`, `lastName`); owners only, others are renamed on their record |
| GET | /auth/company | The company's name, address, phone, email, logo, and `emailAdminsOnQuoteAnswer` (which also covers new work requests and problems on jobs); owners only |
| PATCH | /auth/company | Change any of them (`name`, `address`, `phone`, `email`, `logo`, `emailAdminsOnQuoteAnswer`); owners only |
| GET | /users/:id | A person's login email and role; `:id` is the `userId` on their record |
| POST | /users/:id/reset-link | Email a person a reset link |
| PATCH | /users/:id/email | Correct a person's login email (`email`) |
| PUT | /users/:id/password | Set a new password for a person (`password`) |
| GET | /dashboard | The company at a glance: job counts, today's jobs, jobs needing attention, completed jobs per month, people, and for owners and admins `money` (`timeZone`, such as `America/Chicago`, default `UTC`) |
| GET | /search | The first 5 matches and the `total` in each list the caller may see (`search`, at least 2 characters) |
| GET | /customers | List customers (`page`, `pageSize` up to 100, `search`) |
| POST | /customers | Create a customer (`firstName` and `lastName`, or `businessName`, or all three); optional `account: { email, password }` creates a customer login |
| GET | /customers/:id | Get a customer |
| POST | /customers/:id/login | Give a login to a customer who has none (`email`, `password`) |
| PATCH | /customers/:id | Update a customer (any subset of fields; `null` clears a field) |
| DELETE | /customers/:id | Delete a customer and its login (409 if it has jobs, invoices, or quotes) |
| GET | /customers/:customerId/places | Where a customer has work done, the main place first (`page`, `pageSize`); empty for employees who may not see addresses |
| POST | /customers/:customerId/places | Add one (`addressLine1` required; optional `name`, `addressLine2`, `city`, `state`, `postalCode`, `contactName`, `contactPhone`, `entryNote`) |
| GET | /customers/:customerId/places/:id | Get one |
| PATCH | /customers/:customerId/places/:id | Change any of these; `isActive: false` takes it off the list, and nothing deletes one. 409 for the address of the main place, which is changed on the customer |
| GET | /my/places | A customer's own places: `id`, `isMain`, `label`, `name`, and `address` |
| GET | /customers/:id/statement | What the customer owes today: unpaid `invoices`, `owedCents`, and `pastDueCents` (`timeZone`); owners and admins |
| POST | /customers/:id/statement/email | Email it (`email`, `timeZone`); 409 when nothing is owed |
| GET | /customer-access | What employees and contractors see of customers: `{ employee: { phone, email, address, notes }, contractor: { phone, email, address } }`; owners and admins only |
| PATCH | /customer-access/:role | Switch parts on or off for `employee` or `contractor` (any subset); applies at once |
| GET | /employees | List employees (`page`, `pageSize`, `search`, `isActive=true\|false`) |
| POST | /employees | Create an employee and their login (`firstName`, `lastName`, `email`, `password` required) |
| GET | /employees/:id | Get an employee |
| PATCH | /employees/:id | Update `firstName`, `lastName`, `phone`, `jobTitle`, or `isActive` |
| PUT | /employees/:id/role | Make an employee an admin, or an employee again (`role`: `admin` or `employee`); ends their sessions |
| DELETE | /employees/:id | Delete an employee and their login; their jobs become unassigned |
| GET | /contractors | List contractors (`page`, `pageSize`, `search`, `isActive=true\|false`) |
| POST | /contractors | Create a contractor (`firstName`, `lastName`, `email` required; optional `businessName`); optional `account: { email, password }` creates a contractor login |
| GET | /contractors/:id | Get a contractor |
| POST | /contractors/:id/login | Give a login to a contractor who has none (`email`, `password`) |
| PATCH | /contractors/:id | Update a contractor, including `isActive` |
| DELETE | /contractors/:id | Delete a contractor and their login; their jobs keep no contractor; 409 while they are owed pay |
| GET | /contractors/:contractorId/papers | List a contractor's licenses, insurance, and W-9 (`page`, `pageSize`) |
| POST | /contractors/:contractorId/papers | Add one: `kind` `license` or `insurance` with `number`, `issuer`, `expiresOn`, or `kind` `w9` with only `receivedOn`; 409 for a second W-9 |
| PATCH | /contractors/:contractorId/papers/:paperId | Change any of these but its `kind` |
| DELETE | /contractors/:contractorId/papers/:paperId | Delete it and its copy |
| PUT | /contractors/:contractorId/papers/:paperId/file | Add or replace the copy; the body is the file itself, `image/jpeg` or `application/pdf`, up to 10 MB. 409 for a W-9 |
| GET | /contractors/:contractorId/papers/:paperId/file | Download the copy |
| DELETE | /contractors/:contractorId/papers/:paperId/file | Delete only the copy |
| GET | /my/papers, /my/papers/:paperId/file | The same for the contractor who is logged in, to look at |
| GET | /exports/:kind | A CSV file, not JSON: `invoices`, `invoice-lines`, or `payments` (`from` and `to`, both included, at most two years), or `customers` |
| GET | /contractor-pay | What contractors are owed or were paid: `state` is `owed` (completed jobs), `upcoming` (other jobs), or `paid`, with `totalCents` over all pages (`page`, `pageSize`, `contractorId`, and `from` and `to` for the day it was paid) |
| PUT | /contractor-pay/paid | Mark several as paid on a day, or as not paid (`ids`, `paidOn` or null); 422 and no change unless all name a contractor, 409 if any was already paid |
| GET | /my/pay | The same list for the contractor who is logged in, without the customer or the description |
| GET | /jobs | List jobs (`page`, `pageSize`, `search`, `status`, `customerId`, `contractorId`, `assignedEmployeeId`, `equipmentId`, `placeId`, `callbackOfId`, `view`, `timeZone`, `scheduledFrom`, `scheduledTo`, `day`); with any of these dates, only scheduled jobs, earliest first |
| POST | /jobs | Create a job (`customerId`, `title` required); `placeId` is one of the customer's places, whose address it gets unless `serviceAddress` is sent; `workRequestId` answers a work request with it, `checklistId` copies a saved checklist onto it, and `callbackOfId` says which earlier job it puts right |
| GET | /jobs/:id | Get a job |
| PATCH | /jobs/:id | Update a job; contractors may send only `status`, on jobs assigned to them |
| DELETE | /jobs/:id | Delete a job with its notes, photos, and checklist; 409 once a contractor was paid for it |
| GET | /jobs/:id/history | Who changed what on the job, newest first (`page`, `pageSize`): `byName`, `action` (`created`, `repeated`, `changed`, `emailed`), and `changes` with `field`, `from`, `to` |
| GET | /jobs/:jobId/costs | What the job cost (`page`, `pageSize`), with `totals`: `priceCents`, `costCents`, and `profitCents` over all pages |
| POST | /jobs/:jobId/costs | Add a cost: `kind` (`part`, `contractor`, `other`), `amountCents`, and optional `description`; a `contractor` cost with a `contractorId` on the job is what that contractor is owed; 409 above 100 |
| PATCH | /jobs/:jobId/costs/:costId | Change one; 409 once the contractor was paid |
| DELETE | /jobs/:jobId/costs/:costId | Delete one; 409 once the contractor was paid |
| GET | /reports/money | What was billed, by invoice date, and received, by the day it came in, between `from` and `to`: `totals`, `months`, and payment `methods` |
| GET | /reports/owed | What is owed today in `timeZone`: `totals`, `ages` by how many days late, and the 50 `customers` who owe the most with their unpaid invoices |
| GET | /reports/jobs | Jobs added, completed, and cancelled between `from` and `to` in `timeZone`: `totals` with `averageDays` from added to completed, and `months` |
| GET | /reports/people | Jobs completed between `from` and `to` in `timeZone`, by `employees` and `contractors`, with `totals` |
| GET | /reports/customers | Between `from` and `to` in `timeZone`: `totals`, new customers by `months`, and the ten `best` by amount billed. `quiet` is as of today: customers without work in 90 days |
| GET | /reports/quotes | What became of the quotes dated between `from` and `to`: `totals`, `outcomes`, `months`, and up to 50 still `waiting`; `timeZone` decides what has expired |
| GET | /reports/callbacks | How many jobs completed between `from` and `to` in `timeZone` needed a callback since: `totals` with what the callbacks cost, `months`, the `employees` and `contractors` on those jobs, and up to 50 `jobs` |
| GET | /reports/profit | What completed jobs made between `from` and `to` (both included, at most two years, in `timeZone`): `totals`, `months`, and the five best and worst `jobs` and `customers` |
| GET | /days-off | When employees and contractors are away (`page`, `pageSize`, `from`, `to`, `employeeId`, `contractorId`) |
| POST | /days-off | Add days off: `employeeId` or `contractorId`, `startsOn`, and `endsOn` (both included, at most a year) |
| DELETE | /days-off/:id | Delete them |
| GET | /routes | One person's jobs on a `day` in `timeZone`, in the order they are driven (`employeeId` or `contractorId`; contractors get their own): `stops` and `isReordered` |
| PUT | /routes | Save that order (the same, and `jobIds`); an empty list goes back to the order of time |
| POST | /jobs/:id/email | Email the customer (`kind`: `visit` or `on_the_way`, and `timeZone`); contractors may send only `on_the_way`, on jobs assigned to them |
| GET | /jobs/:jobId/report | What the customer would see of a completed job: `company`, `title`, `completedAt`, `placeLabel`, `serviceAddress`, and the `photos` and `notes` shared with them; 409 unless it is completed |
| GET | /jobs/:jobId/report/photos/:index | One of those photos, by its place in the list from 0 |
| POST | /jobs/:jobId/report/email | Email the customer a private link to it, which replaces any earlier link |
| POST | /public/job-report | The report behind the `token` of a private link; no login |
| POST | /public/job-report/photo | One of its photos (`token`, `index`); no login |
| GET | /jobs/:jobId/problems | Problems reported on a job, those not sorted first (`page`, `pageSize`); contractors get only what they reported |
| POST | /jobs/:jobId/problems | Tell the office that something is wrong (`body`); 409 above 20 that are not sorted |
| PATCH | /jobs/:jobId/problems/:problemId | Mark one as sorted, or not (`resolved`) |
| GET | /checklists | List the saved checklists by name (`page`, `pageSize`) |
| POST | /checklists | Save one (`name`, and `items`, 1 to 50 steps); 409 if the name is taken |
| GET | /checklists/:id | Get one |
| PATCH | /checklists/:id | Change `name` or `items`; jobs that have it stay as they are |
| DELETE | /checklists/:id | Delete one; jobs that have it keep their steps |
| GET | /jobs/:jobId/checklist | List the steps of a job in order, with `doneAt` and `doneByName` (`page`, `pageSize`) |
| POST | /jobs/:jobId/checklist | Add one step (`text`) or a copy of a saved list (`checklistId`); 409 above 100 steps |
| PATCH | /jobs/:jobId/checklist/:itemId | Tick or untick a step (`isDone`) |
| DELETE | /jobs/:jobId/checklist/:itemId | Remove a step |
| GET | /jobs/:jobId/supplies | What has to be bought or brought for a job (`page`, `pageSize`) |
| POST | /jobs/:jobId/supplies | Add something (`name`, optional `quantity`); 409 above 100 |
| PATCH | /jobs/:jobId/supplies/:supplyId | Change `name` or `quantity` |
| DELETE | /jobs/:jobId/supplies/:supplyId | Remove it |
| GET | /supplies | The same for every open job, the earliest first, with the job and customer (`page`, `pageSize`, `from`, `to`, `timeZone`, `hasDate=true\|false`) |
| PUT | /supplies/got | Tick or untick several (`ids`, `isGot`); 422 and no change unless all exist |
| GET | /equipment | List the equipment the caller may see (`page`, `pageSize`, `customerId`, `jobId`, `placeId`) |
| POST | /equipment | Add equipment (`name`, and either `customerId` or `jobId`, which also links it to that job; optional `make`, `model`, `serialNumber`, `location`, `installedOn`, `warrantyUntil`, `notes`, `placeId`); contractors use `jobId` and cannot send `notes` or `placeId` |
| GET | /equipment/:id | Get one |
| PATCH | /equipment/:id | Change any of these but its customer; staff can also set `isActive` to `false` when it is no longer in use |
| DELETE | /equipment/:id | Delete it, and take it off every job |
| PUT | /jobs/:jobId/equipment | Choose which of the customer's equipment the job is about (`equipmentIds`, replacing any before) |
| GET | /price-list | List services and parts by name (`page`, `pageSize`, `search`, `kind=service\|part`, `isActive=true\|false`) |
| POST | /price-list | Add one (`kind`, `name`, `unitPriceCents`; optional `taxable`, true unless given); 409 if the name is already there |
| PATCH | /price-list/:id | Change `name`, `unitPriceCents`, `taxable`, or `isActive`; `false` takes it off the list, and nothing is ever deleted |
| GET | /invoices | List invoices (`page`, `pageSize`, `search` by number or customer, `status`, `customerId`, `jobId`); `status=overdue` and `status=paid_this_month` use `timeZone` |
| POST | /invoices | Create a draft (`customerId`, `issuedOn`, `dueOn`, `items` required; optional `jobId`, `taxMillipercent`, `discountMillipercent` or `discountCents`, `depositCents`, `message`) |
| GET | /invoices/:id | Get an invoice with its items |
| PATCH | /invoices/:id | Edit a draft or an unpaid invoice; `items` replaces all lines |
| POST | /invoices/:id/email | Email the customer a private link (`email`); marks a draft as sent and replaces any earlier link |
| POST | /invoices/:id/remind | Email a reminder to pay with a new private link (`email`, `timeZone`); 409 unless it is unpaid and past due |
| POST | /public/invoice | See an invoice with the `token` from a private link; no login |
| POST | /invoices/:id/send | Mark a draft as sent, which shows it to the customer; no email is sent |
| POST | /invoices/:id/payments | Record a payment, in full or in part (`amountCents`, `receivedOn`, `method`, optional `reference`) |
| DELETE | /invoices/:id/payments/:paymentId | Remove a payment recorded by mistake |
| POST | /invoices/:id/void | Void a sent invoice that has no payments |
| DELETE | /invoices/:id | Delete a draft |
| GET | /quotes | List quotes (`page`, `pageSize`, `search` by number, title, or customer, `status`, `customerId`, `jobId`); `status=expired` uses `timeZone` |
| POST | /quotes | Create a draft (`customerId`, `title`, `issuedOn`, `expiresOn`, `items` required; optional `placeId`, `taxMillipercent`, `discountMillipercent` or `discountCents`, `depositCents`, `message`, and `workRequestId`, the work request it answers) |
| GET | /quotes/:id | Get a quote with its items |
| PATCH | /quotes/:id | Edit a quote that is not accepted; `items` replaces all lines, and a declined quote becomes a draft again |
| POST | /quotes/:id/email | Email the customer a private link (`email`); marks a draft as sent and replaces any earlier link |
| POST | /quotes/:id/remind | Email a follow-up with a new private link (`email`, `timeZone`); 409 unless it is sent, unanswered, and not expired |
| POST | /quotes/:id/send | Mark a draft as sent, which shows it to the customer; no email is sent |
| POST | /quotes/:id/accept | Accept a sent quote and create its job (`revision`) |
| POST | /quotes/:id/decline | Decline a sent quote (`revision`) |
| DELETE | /quotes/:id | Delete a draft |
| POST | /public/quote | See a quote with the `token` from a private link; no login |
| POST | /public/quote/accept, /public/quote/decline | Answer it (`token`, `revision`); no login |
| GET | /work-requests | List work requests (`page`, `pageSize`, `status`) |
| POST | /work-requests | Ask for work from a customer login (`description`, optional `preferredTime` and `placeId`, one of their own places) |
| GET | /work-requests/:id | Get one; owners and admins also get `matches`, customers with the same email or phone |
| PATCH | /work-requests/:id | Decline it, or put it back (`status`: `declined` or `new`); 409 once it has a job or quote |
| POST | /work-requests/:id/customer | Say who it is from: `{ customerId }`, or `{ create: true }` to add them with the details they typed |
| DELETE | /work-requests/:id | Delete one; what was made from it stays |
| GET | /work-requests/link | The public link: `isOn` and `url` |
| PATCH | /work-requests/link | Switch it with `isOn`, or stop the old one with `replace: true`; owners only |
| POST | /public/request/form | The name, phone, and logo behind a link (`code`); no login |
| POST | /public/request | Ask for work through a link (`code`, a name, `phone` or `email`, `addressLine1`, `description`); no login |
| POST | /public/access-request | A company asks to use Muster (`firstName`, `lastName`, `companyName`, `email`; optional `phone`, `trade`, `teamSize`, `plan`, `message`); no login |
| POST | /public/invitation | The `email` and names behind an invitation's `token`; no login |
| GET | /company-requests | List the companies that asked or were invited (`page`, `pageSize`, `status`); operators only, like the next five |
| POST | /company-requests | Invite an `email`, whether or not it asked |
| GET | /company-requests/:id | Get one |
| POST | /company-requests/:id/invite | Email its invitation, which replaces an earlier link; 409 once it joined or if the email has a login |
| PATCH | /company-requests/:id | Decline it, or put it back (`status`: `declined` or `new`); either stops a link that was sent |
| DELETE | /company-requests/:id | Delete one; a company made from it stays |
| GET | /jobs/:jobId/notes | List a job's notes (`page`, `pageSize`) |
| POST | /jobs/:jobId/notes | Add a note (`body` required; optional `visibleToCustomer`, `visibleToContractor`) |
| PATCH | /jobs/:jobId/notes/:noteId | Edit a note or change who can see it |
| DELETE | /jobs/:jobId/notes/:noteId | Delete a note |
| GET | /customers/:customerId/photos | List the photos in a customer's profile (`page`, `pageSize`) |
| POST | /customers/:customerId/photos | Add one; the body is the picture itself, `Content-Type: image/jpeg`, up to 5 MB |
| GET | /customers/:customerId/photos/:photoId/file | The picture |
| PATCH | /customers/:customerId/photos/:photoId | Change the `caption` |
| DELETE | /customers/:customerId/photos/:photoId | Delete a photo from the profile and every job it is on |
| GET | /jobs/:jobId/photos | List the job's photos the caller may see, with attached profile photos marked `fromProfile` |
| POST | /jobs/:jobId/photos?visibleToCustomer=true\|false | Add one, as above; `visibleToCustomer` is required |
| GET | /jobs/:jobId/photos/:photoId/file | The picture |
| PATCH | /jobs/:jobId/photos/:photoId | Change the `caption` or `visibleToCustomer` |
| DELETE | /jobs/:jobId/photos/:photoId | Delete a photo taken on the job |
| PUT | /jobs/:jobId/profile-photos | Choose which profile photos the job shows (`photoIds`, replacing any before); `POST /jobs` takes `profilePhotoIds` |

## Responses

Success: `{ success: true, data }`.
Failure: `{ success: false, error: { code, message, details? } }`.
JSON fields are camelCase. Unknown fields are rejected.

| Status | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Input failed validation; `details` lists each `path` and `message` |
| 400 | `INVALID_JSON`, `BAD_REQUEST` | Malformed JSON, or a value the server cannot accept |
| 400 | `INVALID_PASSWORD` | The current password given for a login change is wrong |
| 400 | `INVALID_RESET_TOKEN` | The reset link is invalid, used, replaced, or expired |
| 400 | `INVALID_EMAIL_LINK` | The link that confirms a new login email is invalid, used, replaced, or expired |
| 400 | `INVALID_INVITATION` | The invitation is invalid, used, replaced, cancelled, or expired |
| 401 | `UNAUTHORIZED` | Not logged in, or wrong credentials |
| 401 | `TOKEN_EXPIRED` | Access token expired; refresh it and retry |
| 401 | `ACCOUNT_DISABLED` | The employee or contractor has been deactivated |
| 403 | `FORBIDDEN` | The role can never perform this action |
| 404 | `NOT_FOUND` | The record does not exist or is not visible to the caller |
| 409 | `CONFLICT` | Duplicate email or name on a list, a list that is full, a customer that still has jobs, invoices, or quotes, a job, invoice, or quote whose status does not allow the action, a customer without an email or who owes nothing, a quote that expired or changed since it was read, a deactivated person, a person who already has a login, a work request that was already answered, or a company that already joined |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 100 KB, a photo over 5 MB, or a contractor's paper over 10 MB |
| 422 | `INVALID_REFERENCE` | The request refers to a record that is not in the company, or that belongs to another customer, such as an invoice for another customer's job |
| 429 | `RATE_LIMITED` | Too many auth requests, reset links to one person, links to confirm an email, emails to customers, work requests, or requests for access |
| 500 | `INTERNAL_ERROR` | Unexpected error; details are only logged on the server |
| 502 | `PHOTO_STORAGE_FAILED` | Cloudflare R2 did not answer or refused |
| 503 | `PHOTOS_NOT_SET_UP` | The `R2_` settings are missing |
| 502 | `EMAIL_FAILED` | A reset link, a link to confirm an email, an invitation, invoice, quote, statement, job report, or visit could not be emailed |
| 503 | `SERVICE_UNAVAILABLE` | `/health` cannot reach the database |

List responses: `data: { items, pagination: { page, pageSize, total, totalPages } }`, with
`pageSize` 20 unless given and at most 100. They come newest first, unless the endpoint says otherwise or its
order is plain from what it lists: saved lists by name, steps in order, days off and dated jobs by date.

## Permissions

| Action | Owner | Admin | Employee | Contractor | Customer |
|---|---|---|---|---|---|
| Dashboard | yes | yes | yes, without money totals | no | no |
| Customers: read | all | all | names, and what is switched on | no | own record |
| Customers: create, update | yes | yes | no | no | no |
| Choose what employees and contractors see of customers | yes | yes | no | no | no |
| Places of a customer: read | yes | yes | when addresses are switched on | no | own, without notes |
| Places of a customer: add, change | yes | yes | no | no | no |
| Customers: delete | yes | yes | no | no | no |
| Employees: read | all | all | all | no | no |
| Employees: create | yes | yes | no | no | no |
| Employees: update, delete | yes | no | no | no | no |
| Employees: choose admins | yes | no | no | no | no |
| Contractors: read | all | all | all | own record | no |
| Contractors: create, update, delete | yes | yes | no | no | no |
| Contractor paperwork: read | all | all | only what expires and when | own | no |
| Contractor paperwork: add, change, delete | yes | yes | no | no | no |
| Contractor pay: see | yes | yes | no | own | no |
| Contractor pay: mark as paid | yes | yes | no | no | no |
| Export files for the accountant | yes | yes | no | no | no |
| Jobs: read | all | all | all | assigned jobs | own jobs |
| Jobs: create, update | yes | yes | yes | no | no |
| Jobs: history | all | all | all | no | no |
| Jobs: costs and profit, and the callbacks report | yes | yes | no | no | no |
| Reports: money in, who owes you, jobs, people, customers, quotes | yes | yes | no | no | no |
| Search everything | yes | yes | except quotes and invoices | no | no |
| Jobs: change status | yes | yes | yes | assigned jobs | no |
| Jobs: email the customer the visit time | yes | yes | yes | no | no |
| Jobs: email the customer "on the way" | yes | yes | yes | assigned jobs | no |
| Jobs: see and email the customer the job report | yes | yes | yes | no | no |
| Jobs: delete | yes | yes | no | no | no |
| Job notes: read | all | all | all | shared, on assigned jobs | shared, on own jobs |
| Job notes: create, update | yes | yes | yes | no | no |
| Job notes: delete | yes | yes | no | no | no |
| Job problems: read, report | all | all | all | on assigned jobs, reading only what they reported | no |
| Job problems: mark as sorted | yes | yes | yes | no | no |
| Customer profile photos: see | yes | yes | yes | only those attached to their job | no |
| Customer profile photos: add, change, delete, attach to a job | yes | yes | no | no | no |
| Job photos: see | all | all | all | all, on assigned jobs | shared, on own jobs |
| Job photos: add | yes | yes | yes | on assigned jobs | no |
| Job photos: change, delete | all | all | their own | their own | no |
| Saved checklists: read | all | all | all | no | no |
| Saved checklists: create, update, delete | yes | yes | no | no | no |
| Job checklist: read, tick | yes | yes | yes | on assigned jobs | no |
| Job checklist: add and remove steps | yes | yes | yes | no | no |
| Equipment: read | all | all | all | linked to assigned jobs, without notes | own, without notes |
| Equipment: add, update | yes | yes | yes | on assigned jobs, without notes | no |
| Equipment: link to a job, delete | yes | yes | no | no | no |
| Parts to get for jobs, and the shopping list | yes | yes | yes | no | no |
| Price list: read, change | yes | yes | no | no | no |
| Invoices: read | all | all | no | no | own, once sent |
| Invoices: create, update, send, record payments, void, delete drafts | yes | yes | no | no | no |
| Quotes: read | all | all | no | no | own, once sent |
| Quotes: create, update, send, delete drafts | yes | yes | no | no | no |
| Quotes: accept, decline | yes | yes | no | no | own, once sent |
| Work requests: read | all | all | no | no | own |
| Work requests: send from a login | no | no | no | no | yes |
| Work requests: answer, delete, copy the link | yes | yes | no | no | no |
| Work requests: switch or replace the link | yes | no | no | no | no |
| Own login: change password, email | yes | yes | yes | yes | yes |
| Own name (others are renamed on their record) | yes | no | no | no | no |
| Route of a day: see, change the order | yes | yes | yes | own | no |
| Days off: view | yes | yes | yes | no | no |
| Days off: add, delete | yes | yes | no | no | no |
| Company name, details, and logo | yes | no | no | no | no |
| Other people's logins: view, give, send link, set email or password | yes, except owners | no | no | no | no |

The source of truth is `backend/src/auth/permissions.ts`. Nobody can ever reach
another company's data; its records return 404, as if they did not exist.

## Business rules

Customer and contractor `notes` are internal: the field is omitted when a customer
or contractor reads their own record.

Owners and admins choose what employees and contractors see of a customer besides
the name. Employees start with nothing switched on; contractors, who only see
customers through their own jobs, start with the phone. Notes can be switched on
for employees only. Fields that are off are left out of the answer, and employees'
search ignores them.

Job statuses are `new`, `scheduled`, `in_progress`, `completed`, and
`cancelled`. `completedAt` is set by the server when a job is completed and
cleared when it is reopened. Dates are ISO 8601 with a timezone. A job that
refers to a customer, contractor, or employee that does not exist in the
company is refused with 422 `INVALID_REFERENCE`.

A job can repeat: `repeat` is `{ every, unit, timeZone }`, with `unit` `week`, `month`, or
`year`, and needs a `scheduledStart`. Completing or cancelling the job creates the next
one, with the same details, attached profile photos, checklist and parts to get (unticked), equipment still in use, and time of day, at the first coming
date in that rhythm; `nextJobId` then points to it. Nothing runs in the background, so only
one coming visit exists at a time. A visit on the 31st
moves to an earlier day in a shorter month, and stays there. To stop, set `repeat` to `null` or delete the coming job.
Customers and contractors are not told that a job repeats.

Nothing is emailed about a visit until someone asks for it with `POST /jobs/:id/email`. A
`visit` email says that the visit is booked, has moved since the last email, or is
cancelled, in the given `timeZone`. It is refused with 409 when the job has no start, is
completed or in the past, or its customer has no contact email. Emails hold only the time
and a cleaned company name. A company can send 100 of them a day, apart from invoices and
quotes, and 5 for one job. Staff get `visitEmailedAt`, `visitEmailedStart`,
`visitEmailedEnd`, and `onTheWayEmailedAt`; contractors only the last; customers none.
Giving the job another customer clears them.

A completed job has a report for its customer, sent only when someone asks. It holds the photos
and notes shared with the customer, as they are when the link is opened, and no price, checklist,
problem, or name of who was there. The email goes to the customer's contact address, which the
sender is not told, and counts as a visit email. Reopening the job or giving it another customer
ends the link for good. Staff get `reportEmailedAt`.

Customers and contractors see only their own jobs. `amountCents` is omitted for
contractors. The people on a job come with it, depending on who asks: owners and
employees get `customerName`, `contractorName`, and `assignedEmployeeName`; a
contractor gets `customerName` and, when switched on, `customerPhone`,
`customerEmail`, and `customerAddress`; a customer gets
`contractorName` and `assignedEmployeeName`. Customers and contractors can read
a job's `description`, so internal remarks belong in notes. Job notes are internal until shared: a customer or contractor sees
only the notes marked visible to them.

Anyone working on a job can report a problem. It counts on the dashboard until staff mark it
as sorted, and owners (and admins under `emailAdminsOnQuoteAnswer`) get an email with only a
link, at most 20 times a day for a company. Customers are never told that problems exist.
`view=problems` on `GET /jobs` is 403 for customers and contractors.

Photos are kept in a private R2 bucket and only ever leave through the API, which
checks access for each one. A profile photo can never be shared with the customer.
Whoever adds a photo to a job chooses whether the customer sees it. A job that moves
to another customer loses its profile photos, and its own photos stop being shared.
Deleting a job or customer deletes their pictures too. A job holds up to 100 photos
and a profile 500.

A saved checklist is copied onto a job, never linked, so changing or deleting it leaves
jobs alone. A ticked step keeps who ticked it first, and when. A job can be completed with
steps left: the web app warns, and the API allows it. Customers are never told of checklists.

Equipment belongs to one customer for good. Linking it to a job shows it to the job's
contractor, for as long as the job is theirs. Its `notes` are left out for contractors and
customers, and customers are not told who changed it. `warrantyUntil` is the last day of the
warranty. A job that moves to another customer loses its equipment, but keeps its steps. A
customer can have up to 200 pieces, and deleting the customer deletes them.

A job's history is written in the same transaction as the change, with names as they were
then, and goes away with the job. It says that the description changed, but not what it
was. Jobs from before the history existed start with an empty one.

A job's profit is its price minus its costs, whether or not it was invoiced. It is `null`
without a price. Employees' pay is not in it. Costs are left out of the history, which
employees read, and are not copied to the next visit of a repeating job.

What a contractor is owed for a job is a cost of that job with a `contractorId`, so profit counts it once.
It is owed once the job is completed, until owners or admins mark it as paid. No money moves. The contractor
sees the amount in `/my/pay`, but not the cost's `description`, and still sees it after being taken off the job
(`jobId` is then null). A paid one is locked until it is marked as not paid.

The profit report counts jobs by the day they were completed. Jobs without a price are left
out of its sums and counted in `withoutPrice`; `withoutCosts` counts those with a price but
no costs, whose whole price is profit. The best lists hold only a profit, the worst only a loss.

The other reports are for whoever may export files. Drafts and void invoices are not in them, and
billed amounts include tax. A job counts as cancelled on the day its history says so, or for jobs
from before the history existed, on the day it last changed. In the people report a job counts in
full for everyone on it, so those rows add up to more than the totals.

A callback is a return visit to put an earlier job right. Its `callbackOfId` is a job of the same customer that
is not a callback itself (409 otherwise), so all return visits count for the first one. Staff also get
`callbackOfTitle`; customers and contractors get neither, and filtering by `callbackOfId` is 403 for them. The
next visit of a repeating callback is not one. A callback given another customer stops being one, and a job with
callbacks keeps its customer. Deleting the first job leaves its callbacks as ordinary jobs. The report leaves out
cancelled callbacks, and does not count callbacks as jobs of their own.

Days off never say why someone is away. Owners and admins change them, and employees see them.
The web app warns when someone gets a job on such a day, and the API allows it. The list leaves
out deactivated people, unless one person is asked for.

A reminder to pay, or a follow-up on a quote, is sent only when someone asks for it, counts towards
the same limits as other invoice and quote emails, and sets `remindedAt`, which customers do not get.

A job has a main employee and a main contractor, and `crew` for everyone else: up to 20 of
`{ kind: "employee" | "contractor", id }`. Sending `crew` replaces the whole list, and whoever is a main
one is left out of it. Contractors in the crew see and do the same as the main one, and nobody but
staff learns who is on the job, except that customers get the names. The `contractorId` and
`assignedEmployeeId` filters find crew too. The next visit of a repeating job keeps the crew,
without anyone deactivated.

Every customer has a main place, which is the address on the customer itself: the database adds it
with the customer, and it stores no address of its own. Others hold their own address. A job, quote,
piece of equipment, or work request can point to one through `placeId`, and the database refuses the
place of another customer. A job's `serviceAddress` is a copy. When a place's address, or the
customer's, is corrected, jobs there that are not completed or cancelled and still had the old address get the new
one, and their history says so. A job that changes customer loses its place, and one that repeats keeps it.

On a job, `place` holds what the place is called for customers, who to call there (`contactName`,
`contactPhone`) and how to get in (`entryNote`) for contractors, and all of it for staff. Customers never get
the last three. A quote's and an invoice's `workAddress` is only set when it is not the customer's own
address. An accepted quote without a place makes its job at the main one. Equipment
added without a place goes to the job's, or else to the main one.

Companies join by invitation only. Someone fills in the form at `/request-access`, or an operator invites
an email directly, and the link that is sent works once, for 7 days. The company's owner logs in with
the email the link went to. An operator is a company's owner with `users.is_operator`, set only by
`npm run operator`. It is read from the database on every call, everyone else gets the same 404 as for an
address that does not exist, and it opens nothing in other companies. The form never says whether an email has a
login or asked before; a second request with the same email changes nothing.

A statement lists invoices that were sent and are not fully paid. Its email has no links, because a new
private link would switch off the one already sent for that invoice. It counts towards the limits on
invoice and quote emails.

`GET /search` asks each list's own service, so nobody finds there what the list would hide.
Searching jobs also looks at the customer's name, except for contractors and customers.

A contractor's licenses and insurance have an `expiresOn`, the last day they count, and a
copy in the private bucket. Employees get only `expiries` (`kind`, `expiresOn`) with a
contractor. The web app warns when a paper runs out before a job, and the API allows it. A
W-9 is never stored, only the day it was received: it shows a Social Security number.
Replacing or deleting a copy, or deleting the contractor, removes the file.

A route is the jobs of one person on one day, except cancelled ones, by time until someone
saves another order. That never changes when a job is. A job added later goes in by its time,
and one that moved to another day or person drops out. No address is sent to a map service:
the web app only makes a link to Google Maps, for whoever opens it.

Exports go by invoice date, and payments by the day received. Drafts are left out. Void
invoices are listed with amounts of 0.00, so sums stay right. Text that a spreadsheet would
run as a formula gets a `'` in front. Customers' `notes` are left out.

The dashboard's cards open the lists they count, with `view` on `GET /jobs` (`today`, `late`,
`unassigned`, `needs_attention`, `problems`, `open`, `completed_this_month`) and `status=paid_this_month`
on `GET /invoices`, for any invoice that got a payment this month. Both use `timeZone`.
Owners and admins also get `papers`, what has expired or expires within 30 days.

On the dashboard, a job needs attention when it is open (`new`, `scheduled`, or
`in_progress`) and either its last scheduled day has passed or nobody is
assigned. Money totals add up the prices of jobs, by the month they were
completed; `money.invoices` adds up what is still owed, what is past due, and payments received this month. "Today",
months, and being past due follow the `timeZone` in the request.

An invoice is `draft`, `sent`, `paid`, or `void`. A draft can be edited, sent, or
deleted. A sent one can be edited (except its customer), paid, or, without payments,
voided. It is paid once its payments reach the total; payments can come in parts
but never add up to more than the total. A paid one is locked until a payment is
removed, and a void one for good. `depositCents` only asks for a deposit; paying
it is an ordinary payment.

The price list only fills in lines: an invoice or quote keeps its own copy, so a new
price never changes one that already exists.

Each of the `items` has a `description`, `quantity`, `unitPriceCents`, and
`taxable` (true unless given). Tax is worked out once, on the taxable lines
together.

An invoice or quote can have one discount on the whole of it: a percentage of the subtotal
(`discountMillipercent`) or an amount (`discountCents`), never both in one request. It comes off
before tax, spread evenly over all lines, so the taxable ones lose their share of it. Answers
always have `discountCents`, what it takes off. A percentage follows the lines when they change.
Send `discountCents: 0` to take a discount off. Lines keep their full price, also in the exports,
where the invoices file has a Discount column.

A payment's `method` is `cash`, `check`, `card`, `bank_transfer`, or `other`, and
null for payments recorded before methods existed. `reference` is a check or
receipt number the customer also sees; card numbers are refused. Past due is
not a status: it is a sent invoice whose `dueOn` has passed. Numbers start at
1001 in each company and are never reused, so a deleted draft leaves a gap.

The server works out every total. A line is `quantity` (up to two decimals) times
`unitPriceCents`; tax is worked out once, on the subtotal, from `taxMillipercent`
(8875 is 8.875%). `issuedOn` and `dueOn` are dates without a time. Payments are
recorded by hand; nothing is charged.

Every invoice comes with its `company`: the name, address, phone, email, and logo
it has now. `logo` is a PNG data URL of at most 90,000 characters and 1000 pixels a
side; the frontend shrinks larger pictures first.

An emailed invoice has a private link to `APP_URL/invoice#token=...` that works
without a login. Only its hash is stored. A new email replaces the link, and
voiding the invoice turns it off. The email holds the number, the amounts, and a
cleaned company name, never other typed text. A company can send 50 of these emails a
day, and 5 for one invoice.

A quote is `draft`, `sent`, `accepted`, or `declined`. Its lines, discount, tax,
deposit, numbers, private link, and email limits work as for invoices. Accepting it creates
a `new` job in the same step, with the quote's `title`, its total as the price, the
address of the work, and the lines without prices as the description, which
contractors on the job can read. `answeredBy` says whether the customer answered
or the company did for them. An accepted quote is locked. Editing a declined one
makes it a draft again and turns its link off.

Every edit raises a quote's `revision`. An answer must name the revision the
person saw, so nobody accepts a price that has changed since; otherwise it gets
409. Expired is not a status: it is a sent quote whose `expiresOn` has passed. The
customer can then no longer accept it, but the company can. The server does not
know the customer's time zone, so it waits until that day is over everywhere.

When a customer answers, with or without a login, the owner gets an email at their
login address. Active admins get it too if the owner turns on
`emailAdminsOnQuoteAnswer`, which is off at first. It holds the number, the total,
and a link that needs a login. An answer the company records itself sends nothing.
If the email fails, the answer still counts. The new job shows up on the dashboard
as needing attention, because nobody is assigned to it yet.

People ask for work at `APP_URL/request/<code>`, without a login, while the owner has the
link switched on; it starts off. The code is public on purpose, so it is stored as it is.
An unknown, replaced, or switched off link gives the same 404. A request is `new`,
`accepted`, or `declined`. It becomes accepted when a job or quote is created with its
`workRequestId`, in the same step and only once. If that job or quote is deleted, it can
be put back to `new`. A request sent from a customer's login always stays that customer's.

One address can send 5 requests an hour through links, a link takes 100 a day, and a
customer login 20. Whatever fills in the hidden `website` field gets a normal answer but
is not saved. Owners, and admins under `emailAdminsOnQuoteAnswer`, get an email with only
a link to the request, for at most 20 requests a day. The sender is never emailed.

Every email is sent as HTML with a clickable link, and as plain text for mail
programs that need it. Only addresses under `APP_URL` become links.

Contractor emails are unique within a company. Login emails are unique across
all companies.

Setting `isActive: false` on an employee or contractor ends their sessions and
blocks new ones: login returns 401 `ACCOUNT_DISABLED`, and refresh returns 401
because their refresh tokens are revoked. An access token already issued keeps
working until it expires (15 minutes by default). Someone deactivated cannot be
newly assigned to a job, but keeps the jobs they already have.

An admin is an employee whose login has the role `admin`. They keep their employee
record, can be assigned to jobs, and can be deactivated. Like deactivation, a
change of role reaches an access token already issued only when it expires.

First and last names are stored separately. Owners, employees,
and contractors always need both. Customers and contractors may also have a
`businessName`, and a customer with one needs no first or last name. Every answer also
has `name`, the one to show: the first and last name together, or for a customer the
business name if there is one. A contractor stored with only a business name shows that
until the person is filled in. The database works it out, so requests cannot set it.

Renaming an employee, contractor, or customer also renames their login. Their
contact email is separate from their login email, except for employees, who
have only the login email.

## Authentication

Auth endpoints except `/auth/me` and `/auth/company` are rate limited per IP, and so is everything under `/public`. Authenticated
requests send `Authorization: Bearer <accessToken>`. Browser clients must
send credentials (`fetch(..., { credentials: 'include' })`) so the refresh
cookie travels with `/auth/refresh` and `/auth/logout`.

The refresh cookie is `SameSite=Strict`, so the frontend must be served from the
same site as the API (for example `app.example.com` and `api.example.com`).
Refresh tokens rotate. Reusing a replaced token ends all of that user's sessions,
except within 10 seconds of its replacement, so that a page reloaded in the
middle of a refresh stays logged in. See `frontend/README.md` for how a client
must handle it.

### Passwords and login emails

Reset links go to `APP_URL/reset-password#token=...`, work once, and expire
after 1 hour. A new link cancels earlier ones, and each person can get at most
3 an hour. Any change of password or login email cancels unused links and ends
all of that person's sessions; someone changing their own gets a new session in
the response. The person is told by email (at the old address when the email
changes).

Existing passwords can never be viewed, because only a one-way hash is stored.
An owner can set a new one instead.

## Known limits

- A login email that an owner sets for someone else takes effect at once, without confirming that it
  works. The owner can correct it. Changing your own needs the link sent to the new address.
- Rate limits are kept in memory per process. Use a shared store before running
  more than one instance.
