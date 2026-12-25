# Muster frontend

Placeholder. The frontend will be built later with Next.js, TypeScript, and
Tailwind CSS, and will consume the API in `/backend`.

## Notes for when the frontend is built

### Only one token refresh at a time
Refresh tokens rotate on every `POST /auth/refresh`. Presenting a token that
was already rotated is treated as theft and revokes all of the user's
sessions. So two tabs or two requests refreshing at the same moment will log
the user out everywhere.

Handle it in the API client:
- Allow a single refresh in flight. Requests that get `401` with code
  `TOKEN_EXPIRED` wait on one shared refresh promise, then retry once.
- Coordinate across tabs (for example `navigator.locks.request('muster-refresh', ...)`
  or a `BroadcastChannel`) so only one tab refreshes.
- Send cookies: `fetch(url, { credentials: 'include' })`.

### Pages that emails link to
- `/reset-password#token=...`: read the token from `location.hash`, remove it
  from the address bar with `history.replaceState`, then send it with the new
  password to `POST /auth/reset-password`. Afterwards, send the user to log in.
- `/forgot-password`: asks for an email and calls `POST /auth/forgot-password`.
  Show the same message whatever was entered.

### Changing your own password or email
`/auth/change-password` and `/auth/change-email` return a new access token and
set a new refresh cookie. Replace the stored access token with it.

### If refresh coordination is not enough
Backend fallback for the refresh problem above: a short grace window (around
10 seconds) in which the immediately previous token is accepted. It weakens
reuse detection slightly, so only add it if needed.
