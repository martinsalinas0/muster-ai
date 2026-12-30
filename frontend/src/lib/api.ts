export interface User {
  id: string;
  companyId: string;
  email: string;
  /** What is shown. */
  name: string;
  firstName: string | null;
  lastName: string | null;
  role: 'owner' | 'admin' | 'employee' | 'contractor' | 'customer';
  /** Whoever runs Muster, who invites companies. The API checks it on every call. */
  isOperator?: true;
}

export interface Company {
  id: string;
  name: string;
}

/** How a company appears on its invoices. */
export interface CompanyDetails {
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  /** A PNG as a data URL. */
  logo: string | null;
}

/** What an owner can change about the company. */
export interface CompanySettings extends CompanyDetails {
  id: string;
  /** Owners are always emailed about quote answers, new work requests, and problems on jobs. */
  emailAdminsOnQuoteAnswer: boolean;
}

interface SessionData {
  user: User;
  accessToken: string;
}

/**
 * A failed API call. `status` is 0 when no usable answer arrived (`NETWORK`)
 * or when another tab logged in as someone else (`SESSION_CHANGED`).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Messages by field name, for validation errors. */
  readonly fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function readFields(details: unknown): Record<string, string> {
  const fields: Record<string, string> = {};
  // INVALID_REFERENCE names one field.
  const field = (details as { field?: unknown } | null | undefined)?.field;
  if (typeof field === 'string') fields[field] = 'No longer exists';
  if (!Array.isArray(details)) return fields;
  for (const d of details as { path?: unknown; message?: unknown }[]) {
    if (typeof d?.path === 'string' && typeof d.message === 'string') fields[d.path] ??= d.message;
  }
  return fields;
}

export interface ApiOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  /** Runs one task at a time across every tab of this browser. */
  lock?: <T>(task: () => Promise<T>) => Promise<T>;
}

const TIMEOUT_MS = 20_000;
/** Pictures can take a while on a phone's connection. */
const PICTURE_TIMEOUT_MS = 90_000;

/**
 * The only code that talks to the API. The access token lives here, in memory,
 * and is never written to browser storage.
 *
 * Refresh tokens are single use, so everything that changes the refresh cookie
 * runs under a lock shared by all tabs, and one tab never runs two refreshes.
 */
export function createApi(options: ApiOptions) {
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const lock = options.lock ?? ((task) => task());

  let session: SessionData | null = null;
  let refreshing: Promise<SessionData> | null = null;
  let onLost: () => void = () => {};

  /** Sends JSON, or a picture as it is. With `asFile`, a good answer is a file too. */
  async function send<T>(method: string, path: string, body?: unknown, token?: string, asFile = false): Promise<T> {
    let status: number;
    let json: unknown;
    const picture = body instanceof Blob;
    try {
      const res = await doFetch(options.baseUrl + path, {
        method,
        credentials: 'include',
        cache: 'no-store',
        headers: {
          ...(body !== undefined && { 'Content-Type': picture ? body.type : 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: body === undefined ? undefined : picture ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(picture || asFile ? PICTURE_TIMEOUT_MS : TIMEOUT_MS),
      });
      status = res.status;
      if (asFile && res.ok) return (await res.blob()) as T;
      json = await res.json();
    } catch {
      throw new ApiError(0, 'NETWORK', 'Cannot reach Muster');
    }
    const answer = json as
      | { success: true; data: T }
      | { success: false; error: { code: string; message: string; details?: unknown } }
      | null;
    if (answer?.success === true) return answer.data;
    if (answer?.success === false && answer.error) {
      throw new ApiError(status, answer.error.code, answer.error.message, readFields(answer.error.details));
    }
    throw new ApiError(0, 'NETWORK', 'Cannot reach Muster');
  }

  function lose() {
    session = null;
    onLost();
  }

  /** Starts a session from the refresh cookie, or renews the current one. */
  function refresh(): Promise<SessionData> {
    refreshing ??= lock(async () => {
      const before = session;
      try {
        const next = await send<SessionData>('POST', '/auth/refresh');
        // Another tab logged in as someone else: never carry on as them.
        if (before && before.user.id !== next.user.id) {
          lose();
          throw new ApiError(0, 'SESSION_CHANGED', 'You are now logged in as someone else');
        }
        session = next;
        return next;
      } catch (err) {
        // Only a clear refusal ends the session, not a bad connection.
        if (before && err instanceof ApiError && err.status === 401) lose();
        throw err;
      }
    }).finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  /** Makes a call with the access token. Renews an expired one and retries once. */
  async function withToken<T>(call: (token: string) => Promise<T>): Promise<T> {
    const used = session ?? (await refresh());
    try {
      return await call(used.accessToken);
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 401) throw err;
      if (err.code !== 'TOKEN_EXPIRED') {
        if (session === used) lose();
        throw err;
      }
      // Another request may already have renewed it, but for the same person only.
      const current = session && session !== used && session.user.id === used.user.id ? session : await refresh();
      if (current.user.id !== used.user.id) throw new ApiError(0, 'SESSION_CHANGED', 'You are now logged in as someone else');
      return call(current.accessToken);
    }
  }

  const request = <T>(method: string, path: string, body?: unknown) =>
    withToken((token) => send<T>(method, path, body, token));

  /**
   * Changes the caller's own password, which replaces their session. Only the
   * call itself holds the lock: renewing the token takes the same lock.
   */
  const changePassword = (body: { currentPassword: string; newPassword: string }) =>
    withToken((token) =>
      lock(async () => {
        const next = await send<SessionData>('POST', '/auth/change-password', body, token);
        session = next;
        return next.user;
      }),
    );

  function start(path: string, body: unknown) {
    return lock(async () => {
      const next = await send<SessionData & { company: Company }>('POST', path, body);
      session = next;
      return next;
    });
  }

  return {
    request,
    /** Loads a file, such as a picture. Its address needs the access token, so a page cannot link to it. */
    file: (path: string) => withToken((token) => send<Blob>('GET', path, undefined, token, true)),
    refresh,
    /** Called when the session ends without the user asking for it. */
    onSessionLost(handler: () => void) {
      onLost = handler;
    },
    /** Drops the access token, so the next request starts from the cookie. */
    forget() {
      session = null;
    },
    login: (input: { email: string; password: string }) => start('/auth/login', input),
    register: (input: { token: string; companyName: string; firstName: string; lastName: string; password: string }) =>
      start('/auth/register', input),
    logout: () =>
      lock(async () => {
        await send('POST', '/auth/logout');
        session = null;
      }),
    changePassword,
    /** Sends a link to the new address. The login stays as it is until `confirmEmail`. */
    changeEmail: (input: { currentPassword: string; email: string }) => request('POST', '/auth/change-email', input),
    confirmEmail: (input: { token: string; password: string }) => send('POST', '/auth/confirm-email', input),
    me: () => request<{ user: User; company: Company }>('GET', '/auth/me'),
    /** Opens a private link from an email. Needs no login. */
    openLink: <T>(what: 'invoice' | 'quote' | 'job-report', token: string) => send<T>('POST', `/public/${what}`, { token }),
    /** A photo of a job report, by its place in the report's list. */
    openReportPhoto: (token: string, index: number) =>
      send<Blob>('POST', '/public/job-report/photo', { token, index }, undefined, true),
    /** Answers a quote through its private link. The revision is the version the person has seen. */
    answerLink: <T>(answer: 'accept' | 'decline', token: string, revision: number) =>
      send<T>('POST', `/public/quote/${answer}`, { token, revision }),
    /** Whose public request link this is. Needs no login, like sending the form. */
    requestForm: <T>(code: string) => send<T>('POST', '/public/request/form', { code }),
    sendRequest: (code: string, body: Record<string, string>) => send('POST', '/public/request', { code, ...body }),
    /** A company asks to use Muster. */
    requestAccess: (body: Record<string, string | null>) => send('POST', '/public/access-request', body),
    /** What the link in an invitation is for. */
    openInvitation: <T>(token: string) => send<T>('POST', '/public/invitation', { token }),
    forgotPassword: (email: string) => send('POST', '/auth/forgot-password', { email }),
    resetPassword: (input: { token: string; password: string }) => send('POST', '/auth/reset-password', input),
  };
}

function browserLock<T>(task: () => Promise<T>): Promise<T> {
  // Missing on old browsers and on plain http addresses other than localhost.
  if (typeof navigator === 'undefined' || !navigator.locks) return task();
  return navigator.locks.request('muster-session', task) as Promise<T>;
}

export const api = createApi({
  baseUrl: (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, ''),
  lock: browserLock,
});
