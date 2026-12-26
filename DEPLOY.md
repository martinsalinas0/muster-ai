# Putting Muster online

`render.yaml` describes both parts for [Render](https://render.com): the API and
the web app. Once connected, every merge into `main` goes live by itself, after
new database migrations have been applied.

Below, `example.com` stands for your domain. The app and the API must share it,
because the login cookie only works within one site. The free `onrender.com`
addresses do not count as one site, so logging in fails on those.

| What | Address |
|---|---|
| App | `https://app.example.com` |
| API | `https://api.example.com` |

## What it costs

In December 2026: two always-on Render services at $7 a month each, on the free
Hobby workspace, which includes two custom domains. Neon and Resend have free
plans. Check their pricing pages before you sign up.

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
| `APP_URL` | `https://app.example.com` |
| `CORS_ORIGINS` | `https://app.example.com` |
| `RESEND_API_KEY` | The new Resend key |
| `EMAIL_FROM` | `Muster <no-reply@example.com>`, on the verified domain |
| `NEXT_PUBLIC_API_URL` | `https://api.example.com` |

Render makes `JWT_ACCESS_SECRET` itself. Type these only into Render: never
into a file in this repository, a chat, or an email.

## 4. Addresses

In each service, under Settings, Custom Domains, add its address. Then, where
your domain is managed, add a `CNAME` record for `app` and one for `api`, each
pointing to the `onrender.com` address Render shows, and press Verify. Render
sets up HTTPS by itself.

## 5. Check it

- [ ] `https://api.example.com/health` answers `"database":"ok"`
- [ ] Sign up at `https://app.example.com/signup`, reload, and stay logged in
- [ ] Add a customer with a login and a job; log in as them on a phone
- [ ] Use "Forgot password": the email arrives and its link opens the live app
- [ ] The rate limit sees real addresses (below)

**Rate limit.** `TRUST_PROXY` must be the number of proxies in front of the API.
Too low, and everyone shares one login limit. Too high, and an attacker can
dodge it. Render does not document the number; 3 is what others have measured.
Run this twice, with a different made-up address each time:

```sh
curl -s -o /dev/null -D - -X POST https://api.example.com/auth/logout \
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
