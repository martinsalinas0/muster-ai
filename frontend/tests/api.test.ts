import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApi } from '../src/lib/api';

const user = { id: 'u1', companyId: 'c1', email: 'a@example.test', name: 'A', role: 'owner' as const };
const ok = (data: unknown) => Response.json({ success: true, data });
const fail = (status: number, code: string, details?: unknown) =>
  Response.json({ success: false, error: { code, message: code, details } }, { status });

/** A fake API whose access tokens are t1, t2, ... and only `valid` works. */
function setup() {
  const server = { valid: 't1', issued: 1, refreshes: 0, userId: 'u1', refresh: null as null | (() => Response) };
  const calls: { path: string; init: RequestInit }[] = [];
  const fetchFake = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    const path = String(url).replace('http://api', '');
    calls.push({ path, init });
    await new Promise((r) => setTimeout(r, 5));
    if (path === '/auth/login') return ok({ user, accessToken: 't1', company: { id: 'c1', name: 'C' } });
    if (path === '/auth/logout') return ok({ loggedOut: true });
    if (path === '/auth/refresh') {
      server.refreshes++;
      if (server.refresh) return server.refresh();
      server.valid = `t${++server.issued}`;
      return ok({ user: { ...user, id: server.userId }, accessToken: server.valid });
    }
    const token = (init.headers as Record<string, string>).Authorization;
    if (path === '/auth/change-password' && token === `Bearer ${server.valid}`) {
      server.valid = `t${++server.issued}`;
      return ok({ user, accessToken: server.valid });
    }
    return token === `Bearer ${server.valid}` ? ok({ path }) : fail(401, 'TOKEN_EXPIRED');
  });
  let tail: Promise<unknown> = Promise.resolve();
  const lock = <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task);
    tail = run.catch(() => {});
    return run;
  };
  const make = () => createApi({ baseUrl: 'http://api', fetch: fetchFake as typeof fetch, lock });
  return { server, calls, fetchFake, make, api: make() };
}

const credentials = { email: 'a@example.test', password: 'password' };
const codeOf = (p: Promise<unknown>) => p.then(() => 'ok', (e: ApiError) => e.code);

describe('api client', () => {
  it('refreshes once when many requests find the token expired', async () => {
    const { api, server } = setup();
    await api.login(credentials);
    server.valid = 'none';
    const all = await Promise.all(['/a', '/b', '/c', '/d'].map((p) => api.request('GET', p)));
    expect(all).toHaveLength(4);
    expect(server.refreshes).toBe(1);
  });

  it('starts from the cookie when it has no token yet, with one refresh', async () => {
    const { api, server } = setup();
    await Promise.all([api.request('GET', '/a'), api.request('GET', '/b')]);
    expect(server.refreshes).toBe(1);
  });

  it('retries only once', async () => {
    const { api, server, calls } = setup();
    await api.login(credentials);
    server.valid = 'none';
    server.refresh = () => ok({ user, accessToken: 'still-expired' });
    expect(await codeOf(api.request('GET', '/a'))).toBe('TOKEN_EXPIRED');
    expect(calls.filter((c) => c.path === '/a')).toHaveLength(2);
    expect(server.refreshes).toBe(1);
  });

  it('sends cookies always and the token only on authenticated requests', async () => {
    const { api, calls } = setup();
    await api.login(credentials);
    await api.request('GET', '/a');
    expect(calls.every((c) => c.init.credentials === 'include')).toBe(true);
    expect(calls[0]!.init.headers).not.toHaveProperty('Authorization');
    expect(calls[1]!.init.headers).toHaveProperty('Authorization', 'Bearer t1');
  });

  it('ends the session when the refresh is refused', async () => {
    const { api, server } = setup();
    const lost = vi.fn();
    api.onSessionLost(lost);
    await api.login(credentials);
    server.valid = 'none';
    server.refresh = () => fail(401, 'UNAUTHORIZED');
    expect(await codeOf(api.request('GET', '/a'))).toBe('UNAUTHORIZED');
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('keeps the session when the refresh fails for another reason', async () => {
    const { api, server } = setup();
    const lost = vi.fn();
    api.onSessionLost(lost);
    await api.login(credentials);
    server.valid = 'none';
    server.refresh = () => fail(429, 'RATE_LIMITED');
    expect(await codeOf(api.request('GET', '/a'))).toBe('RATE_LIMITED');
    server.refresh = () => {
      throw new TypeError('offline');
    };
    expect(await codeOf(api.request('GET', '/a'))).toBe('NETWORK');
    expect(lost).not.toHaveBeenCalled();
    server.refresh = null;
    expect(await codeOf(api.request('GET', '/a'))).toBe('ok');
  });

  it('never repeats a request as a different person', async () => {
    const { api, server, calls } = setup();
    const lost = vi.fn();
    api.onSessionLost(lost);
    await api.login(credentials);
    server.valid = 'none';
    server.userId = 'u2';
    const results = await Promise.all([1, 2].map(() => codeOf(api.request('POST', '/jobs', {}))));
    expect(results).toEqual(['SESSION_CHANGED', 'SESSION_CHANGED']);
    expect(calls.filter((c) => c.path === '/jobs')).toHaveLength(2);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('changes a password with an expired token, and carries on with the new one', async () => {
    const { api, server, calls } = setup();
    await api.login(credentials);
    server.valid = 'none';
    const input = { currentPassword: 'old', newPassword: 'new-password' };
    expect(await codeOf(api.changePassword(input))).toBe('ok');
    expect(calls.filter((c) => c.path === '/auth/change-password')).toHaveLength(2);
    expect(server.refreshes).toBe(1);
    expect(await codeOf(api.request('GET', '/a'))).toBe('ok');
    expect(server.refreshes).toBe(1);
  });

  it('keeps the session when the current password is wrong', async () => {
    const { api, fetchFake } = setup();
    const lost = vi.fn();
    api.onSessionLost(lost);
    await api.login(credentials);
    fetchFake.mockResolvedValueOnce(fail(400, 'INVALID_PASSWORD'));
    expect(await codeOf(api.changeEmail({ currentPassword: 'x', email: 'b@example.test' }))).toBe('INVALID_PASSWORD');
    expect(await codeOf(api.request('GET', '/a'))).toBe('ok');
    expect(lost).not.toHaveBeenCalled();
  });

  it('never runs two cookie changes at once across tabs', async () => {
    const { make, fetchFake } = setup();
    const one = make();
    await one.login(credentials);
    let active = 0;
    let most = 0;
    const answer = fetchFake.getMockImplementation()!;
    fetchFake.mockImplementation(async (...args) => {
      most = Math.max(most, ++active);
      try {
        return await answer(...args);
      } finally {
        active--;
      }
    });
    await Promise.all([make().refresh(), make().refresh(), make().logout(), make().login(credentials), one.changePassword({ currentPassword: 'a', newPassword: 'b' })]);
    expect(most).toBe(1);
  });

  it('reads field messages, and reports an unreadable answer as a network problem', async () => {
    const { api, fetchFake } = setup();
    fetchFake.mockResolvedValueOnce(
      fail(400, 'VALIDATION_ERROR', [
        { path: 'email', message: 'Invalid email address' },
        { path: 'email', message: 'second' },
      ]),
    );
    const err = await api.login(credentials).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).fields).toEqual({ email: 'Invalid email address' });
    fetchFake.mockResolvedValueOnce(new Response('<html>', { status: 502 }));
    expect(await codeOf(api.login(credentials))).toBe('NETWORK');
  });
});

describe('pictures', () => {
  it('are sent as they are and loaded as files, renewing an expired token', async () => {
    const { api, server, calls } = setup();
    await api.login(credentials);
    await api.request('POST', '/photos', new Blob(['x'], { type: 'image/jpeg' }));
    const sent = calls.at(-1)!.init;
    expect(sent.body).toBeInstanceOf(Blob);
    expect((sent.headers as Record<string, string>)['Content-Type']).toBe('image/jpeg');
    server.valid = 'none';
    expect(await api.file('/photos/1/file')).toBeInstanceOf(Blob);
    expect(server.refreshes).toBe(1);
  });
});
