# Putting Muster online

`render.yaml` describes both parts for [Render](https://render.com): the API and
the web app. Once connected, every merge into `main` goes live by itself, after
new database migrations have been applied.

The app and the API must share a domain, because the login cookie only works
within one site. The free `onrender.com`
addresses do not count as one site, so logging in fails on those.

| What | Address |
|---|---|
| App | `https://app.jdsalco.com` |
| API | `https://api.jdsalco.com` |

## What it costs

Nothing to start: `render.yaml` uses Render's free plan, and Neon and Resend
have free plans too (checked in December 2026). The free plan suits trying
Muster out, not running a business on it. Render itself says not to use it for
production, because:

- A service sleeps after 15 minutes without visitors and takes about a minute
  to wake. The app may say "Cannot reach Muster" while the API wakes; wait a
  minute and try again.
- Render may restart a free service at any time.

### Moving to paid plans

Before real customers depend on it, change `plan: free` to `plan: 0.5c-512mb`
for both services in `render.yaml` ($7 a month each in December 2026). Then also
move `npm run migrate` out of the API's `buildCommand` into its own line,
`preDeployCommand: npm run migrate`, so migrations run only once a build has
fully succeeded.

## 1. Database

In Neon, create a **new project** for live data. Never use the development or
test database: the tests erase theirs. Pick a region near the one in
`render.yaml`, which you can edit first. Copy the **direct** connection string
(not the pooled one).

Neon's free plan can only undo the last 6 hours. Consider a paid plan once real
customers depend on it.

## 2. Email

In Resend, add your domain and create the DNS records it shows you. Once it is
verified, create a new API key for the live app that can only send email.

## 3. Services

1. Merge into `main`, so that Render can see `render.yaml`.
2. In Render, choose New, then Blueprint, and pick this repository.
3. Fill in the values it asks for:

| Variable | Value |
|---|---|
| `DATABASE_URL` | The direct connection string of the live database |
| `APP_URL` | `https://app.jdsalco.com` |
| `CORS_ORIGINS` | `https://app.jdsalco.com` |
| `RESEND_API_KEY` | The new Resend key |
| `EMAIL_FROM` | `Muster <no-reply@jdsalco.com>`, on the verified domain |
| `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | A bucket for live photos only, with public access off, and its own token with Object Read & Write on that bucket |
| `NEXT_PUBLIC_API_URL` | `https://api.jdsalco.com` |

Render makes `JWT_ACCESS_SECRET` itself. Type these only into Render: never
into a file in this repository, a chat, or an email.

## 4. Addresses

In each service, under Settings, Custom Domains, add its address. Then, where
your domain is managed, add a `CNAME` record for `app` and one for `api`, each
pointing to the `onrender.com` address Render shows, and press Verify. Render
sets up HTTPS by itself.

`jdsalco.com` already has a website and Google email. Only add records, here and for
Resend: leave the ones that are there alone, above all `MX` and the `TXT` starting `v=spf1`.

## 5. Check it

- [ ] `https://api.jdsalco.com/health` answers `"database":"ok"`
- [ ] Set up the first company (below), reload, and stay logged in
- [ ] Add a customer with a login and a job; log in as them on a phone
- [ ] Use "Forgot password": the email arrives and its link opens the live app
- [ ] The rate limit sees real addresses (below)

**First company.** Companies join by invitation, so the first needs a link made by hand. On your own
computer, in `backend`, run this with the live values. The first line keeps the address out of your
shell's history:

```sh
read -rs DATABASE_URL && export DATABASE_URL   # paste it, then press Enter
APP_URL=https://app.jdsalco.com npm run operator -- you@example.com
```

Open the link it prints and set up your company. Then run the second line again, which adds Company
requests to your menu, and finish with `unset DATABASE_URL`.

**Rate limit.** `TRUST_PROXY` must be the number of proxies in front of the API.
Too low, and everyone shares one login limit. Too high, and an attacker can
dodge it. Render does not document the number; 3 is what others have measured.
Run this twice, with a different made-up address each time:

```sh
curl -s -o /dev/null -D - -X POST https://api.jdsalco.com/auth/logout \
  -H 'X-Forwarded-For: 203.0.113.1' | grep -i '^ratelimit:'
```

The remaining number (`r=`) must go down by one on the second run. If it does
not, lower `TRUST_PROXY`. Then run it from another network, such as a phone's:
it must start from the full 300. If it does not, raise `TRUST_PROXY`.

## Later

- **Undo a bad release:** in Render, open the service, then roll back to an
  earlier deploy. Migrations are not undone, so keep each one compatible with
  the release before it.
- **Logs:** each service has a Logs page. They never contain passwords or tokens.
- **Never** run `npm run seed` or the tests against the live database.
