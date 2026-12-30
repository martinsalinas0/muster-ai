# Muster frontend

Next.js, TypeScript, and Tailwind CSS. It uses the API in `/backend`, which
must be running.

```sh
cd frontend
npm install
npm run dev             # http://localhost:3000
```

The API's address comes from `NEXT_PUBLIC_API_URL` (default
`http://localhost:4000`). To change it, copy `.env.example` to `.env.local`.
Everything in that file is visible in the browser, so never put a secret in it.
The value is fixed when the app is built.

| Script | Purpose |
|---|---|
| `npm run dev` | Run with live reload |
| `npm run build` / `npm start` | Build for production and run it |
| `npm run typecheck` | Type check |
| `npm test` | Run the tests |

## Pages

| Path | Who | Purpose |
|---|---|---|
| `/` | logged in | Home: the dashboard for owners, admins, and employees (only owners and admins see money totals); sends customers and contractors to `/jobs` |
| `/calendar` | owner, admin, employee | Scheduled jobs by day, week, month, or as a list, for everyone or one person. Choosing an empty time starts a new job. Cancelled jobs are left out |
| `/route` | owner, admin, employee, contractor | One person's jobs on one day, in the order they are driven, to change and to open in Google Maps. Contractors see only their own |
| `/jobs` | logged in | Jobs (customers and contractors: their own), with search, a status filter, and pages, all kept in the address |
| `/jobs/new` | owner, admin, employee | Create a job, and its customer if needed; `?start=` and `?end=` fill in a time picked on the calendar, `?request=` fills it in from a work request, and `?callback=` from a finished job to put right. Warns when someone is already booked then, and can email the customer the visit time |
| `/jobs/[id]` | logged in | One job, its checklist, parts to get, equipment, photos, notes, and callbacks; change its status (with a warning when steps are left), assign it and schedule it without opening the edit page, write notes and choose who sees them, and look up who changed what. Owners and admins also see what it cost and made. Only owners and admins delete. Buttons email the customer the visit time or "on my way", report a problem to the office, and open the report of a completed job. Customers and contractors get a simpler page with the notes shared with them; contractors can change the status, say they are on the way, and report a problem |
| `/jobs/[id]/edit` | owner, admin, employee | Edit a job; only the changed fields are sent |
| `/jobs/[id]/report` | owner, admin, employee | What the customer will see of a completed job, and a button to email it |
| `/shopping` | owner, admin, employee | What unfinished jobs need, added up for this week, next week, all, or jobs without a date, to tick off |
| `/checklists` | owner, admin | Saved lists of steps to put on a job |
| `/equipment` | customer | Their own equipment, to look at |
| `/equipment/new` | all but customers | Add equipment for a customer (`?customer=`, and perhaps `&place=`) or from a job (`?job=`); contractors only from their jobs |
| `/equipment/[id]`, `/equipment/[id]/edit` | logged in; customers cannot edit | One piece of equipment, its warranty, and the jobs done on it. Only owners and admins delete |
| `/contractor-pay` | owner, admin | What contractors are owed for completed jobs, what is agreed for others, and what was paid, to mark as paid (`?contractor=` shows one) |
| `/pay` | contractor | The same about themselves, to look at |
| `/paperwork` | contractor | Their own license, insurance, and W-9 record, to look at and download |
| `/reports/money`, `/reports/owed`, `/reports/jobs` | owner, admin | What was billed and paid, who owes money and how late it is, and how many jobs were added, completed, and cancelled |
| `/reports/people`, `/reports/customers`, `/reports/quotes` | owner, admin | Who finished which jobs, which customers bring in the most, are new, or have gone quiet, and what became of quotes |
| `/reports/profit` | owner, admin | What completed jobs made, by month, job, and customer |
| `/reports/callbacks` | owner, admin | How many finished jobs needed a return visit, whose they were, and what that cost |
| `/export` | owner, admin | Download invoices, their lines, payments, and customers for the accountant |
| `/requests` | owner, admin, customer | Work requests with a status filter, and the public link to copy; only owners switch or replace it. Customers see and send their own |
| `/requests/new` | customer | Ask for work |
| `/requests/[id]` | owner, admin | One request: say who the customer is, then make a quote or job from it, decline it, or delete it |
| `/invoices` | owner, admin, customer | Invoices (customers: their own, once sent), with search and a status filter |
| `/invoices/new` | owner, admin | Create a draft; `?job=` or `?quote=` fills it in from a job or an accepted quote |
| `/invoices/[id]` | owner, admin, customer | One invoice, ready to print. Owners and admins email it, record payments, void it, or delete a draft |
| `/invoices/[id]/edit` | owner, admin | Edit a draft or an unpaid invoice |
| `/quotes` | owner, admin, customer | Quotes (customers: their own, once sent), with search and a status filter |
| `/quotes/new` | owner, admin | Create a draft; `?request=` fills it in from a work request |
| `/quotes/[id]` | owner, admin, customer | One quote, ready to print. Customers accept or decline it; owners and admins email it, record an answer, make an invoice from it, or delete a draft |
| `/quotes/[id]/edit` | owner, admin | Edit a quote that is not accepted |
| `/price-list/services`, `/price-list/parts` | owner, admin | Saved services and parts with their prices. Invoices and quotes pick lines from them, and can save a line to them |
| `/customers`, `/employees`, `/contractors` | owner, admin, employee | Lists with search and pages |
| `/customers/[id]` and so on | owner, admin, employee | One person, a customer's places, jobs, equipment, and profile photos (owners and admins also their quotes and invoices), and a contractor's paperwork (owners and admins). Employees see only what is switched on for them about customers. Owners also manage their login, deactivate, delete, and choose admins |
| `/customers/[id]/places/[placeId]` | owner, admin, employee (if they may see addresses) | One place of a customer: its address, who to call, how to get in, its jobs, and its equipment |
| `/customers/[id]/places/new`, `/customers/[id]/places/[placeId]/edit` | owner, admin | Add or change a place |
| `/customers/[id]/statement` | owner, admin | What a customer owes, to print or email |
| `/customers/new`, `/customers/[id]/edit` and so on | owner, admin (only owners edit employees) | Add or edit a person |
| `/permissions` | owner, admin | Choose what employees and contractors see of customers besides the name |
| `/help` | logged in | Questions and answers for the reader's role, and how to reach the company or JD SalCo |
| `/account` | logged in | Change your own login email (with a link sent to the new one) and password; owners also change their name, the company's name, contact details, and logo, and whether admins are emailed about quote answers, work requests, and problems on jobs |
| `/muster`, `/muster/features`, `/muster/pricing`, `/muster/questions` | anyone | About Muster, for people who do not use it yet |
| `/muster/privacy`, `/muster/terms` | anyone | The privacy policy and the terms |
| `/request-access` | logged out | Ask to use Muster (`?plan=` picks a plan) |
| `/signup#token=...` | logged out | Set up a company from an invitation. Without a link, it points to `/request-access` |
| `/company-requests`, `/company-requests/[id]` | operators | Companies that asked for access: invite, decline, or delete them, or invite one that did not ask |
| `/login` | logged out | Log in |
| `/forgot-password` | anyone | Ask for a reset link |
| `/request/[code]` | anyone with a company's link | Ask that company for work |
| `/invoice#token=...` | anyone with a link | One invoice, opened from an email |
| `/quote#token=...` | anyone with a link | One quote, opened from an email, to accept or decline |
| `/job-report#token=...` | anyone with a link | What was done on one job, opened from an email |
| `/reset-password#token=...` | anyone with a link | Choose a new password |
| `/confirm-email#token=...` | anyone with a link | Confirm a new login email with the password |

## Where things are

- `src/lib/api.ts`: the only code that calls the API
- `src/lib/session.tsx`: who is logged in (`useSession`)
- `src/lib/use-form.ts`: submitting a form and showing its errors
- `src/components/gate.tsx`: `UserOnly`, `StaffOnly`, and `GuestOnly` pages
- `src/lib/photos.ts`: shrinking a picture before it is sent
- `src/lib/use-load.ts`: loading data for a page
- `src/lib/use-link-token.ts` and `src/app/(public)/with-link.tsx`: reading a private link's token and opening what it is for
- `src/lib/messages.ts`: what to tell a person when a request fails
- `src/lib/jobs.ts`: job statuses, the dashboard's lists, and how times and prices are written
- `src/lib/dashboard.ts`: the dashboard's data and month names
- `src/lib/calendar.ts`: the dates each calendar view covers and where a job sits on it. The
  grid is `react-big-calendar`, restyled in `src/app/(app)/calendar/calendar.css`
- `src/lib/clashes.ts`: finds jobs that book the same person at the same time
- `src/lib/job-warnings.ts`: what to warn about before a job is saved: clashes, days off, and papers that run out
- `src/lib/checklists.ts`: the checklist form, and what is left to tick
- `src/lib/supplies.ts`: what jobs need, and the shopping list that adds it up
- `src/lib/equipment.ts`: the equipment form, and the wording of a warranty
- `src/lib/search.ts` and `src/components/search-box.tsx`: the search in the top bar, for owners,
  admins, and employees
- `src/lib/job-problems.ts`: problems reported to the office from a job
- `src/lib/job-report.ts` and `src/components/job-report-view.tsx`: what the customer sees of a completed job
- `src/lib/job-costs.ts`: what a job cost
- `src/lib/contractor-pay.ts` and `src/components/pay-tabs.tsx`: what contractors are owed and were paid
- `src/lib/reports.ts`: the profit report and the wording of what it leaves out
- `src/lib/days-off.ts`: when people are away, for the warning and the calendar
- `src/lib/job-history.ts`: the wording of a job's history
- `src/lib/company-requests.ts`: companies asking to join, for operators, and the form they fill in
- `src/lib/help.ts`: the questions and answers on the help page, by role
- `src/lib/site.ts`: where to reach JD SalCo, and the privacy and terms pages
- `src/components/page-crashed.tsx`: what `error.tsx` and `global-error.tsx` show when a page breaks
- `src/app/icon.svg`, `src/app/manifest.ts`, and `public/`: the icon, and what makes Muster installable on a phone.
  The PNG icons are drawn from `icon.svg`: make them again when it changes
- `src/lib/plans.ts`: the plans and prices on the pricing page. Placeholders: nothing is charged or limited
- `src/app/(site)/muster/pictures`: pictures of the app, taken in the demo company and never in a real one
- `src/lib/places.ts`: a customer's places, which one a form starts with, and their form
- `src/lib/directions.ts`: opens an address in the device's maps app, or a whole trip in Google Maps
- `src/lib/route.ts`: one person's stops for a day and their order
- `src/lib/statements.ts`: what one customer owes
- `src/lib/papers.ts`: contractors' papers, and the wording of what runs out
- `src/lib/exports.ts`: the files for the accountant and their dates
- `src/lib/save-file.ts`: hands a file to the browser as a download
- `src/lib/visits.ts`: which emails about a visit can be sent now
- `src/lib/job-form.ts`: turns the job form into an API request (prices, times)
- `src/lib/invoices.ts`: statuses, totals while typing, and the invoice form
- `src/lib/quotes.ts`: the same for quotes
- `src/lib/price-list.ts` and `src/components/price-list-picker.tsx`: saved services and parts, and picking from them
- `src/lib/work-requests.ts`: work requests, and what a job or quote made from one starts with
- `src/components/charges-fields.tsx`: the lines, discount, tax, and deposit fields that invoices and quotes share
- `src/lib/logo.ts`: shrinks a chosen picture to a small PNG in the browser
- `src/lib/notes.ts`: turns the note form into an API request; notes start internal
- `src/lib/people.ts`: the three kinds of people, their fields, and who may manage them;
  `src/app/(app)/[kind]` has one set of pages for all three
- `src/components/confirm.tsx`: asks before deleting or deactivating
- `src/components/with-record.tsx`: loads one record or says it is missing
- `src/components/person-picker.tsx`: search box to choose a person
- `src/components/ui.tsx`: buttons, fields, and messages
- `src/lib/roles.ts`: what each role counts as (`isStaff`, `isManager`, `seesInvoices`)
- `src/lib/menu.ts`: the side menu's categories and links for each role, and which one is current
- `src/components/side-menu.tsx`: the side menu for owners, admins, and employees. It collapses
  to icons, and slides in from a Menu button on small screens. The browser remembers, in
  `localStorage`, only whether it is collapsed and which categories are open
- `src/app/(app)/layout.tsx`: frame of every logged-in page: the side menu for staff, and a
  menu across the top for customers and contractors

## Sessions

The access token is kept in memory only. The refresh token is in a cookie that
scripts cannot read. A page load therefore starts with `POST /auth/refresh`.

Refresh tokens are single use, and reusing an old one ends all of a person's
sessions. So `api.ts` makes sure that:
- one tab never runs two refreshes: requests share one, then retry once
- tabs take turns: every call that changes the cookie runs under one
  `navigator.locks` lock, which browsers allow only on HTTPS or localhost
- a request is never repeated if another tab has logged in as someone else

A reload can still interrupt a refresh, so the API accepts a replaced token for
10 more seconds. Logging in or out in one tab updates the others.

Only a 401 ends the session. If the API cannot be reached, the page says so and
offers to try again.

`/auth/change-password` returns a new access token and sets a new cookie, so
`api.ts` runs it under the same lock. `/auth/confirm-email` ends every session.
