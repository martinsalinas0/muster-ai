import type { Queryable } from '../../db/pool.ts';
import { offsetOf } from '../../lib/pagination.ts';
import type {
  AccessRequestInput,
  CompanyRequestStatus,
  ListCompanyRequestsInput,
  Plan,
  TeamSize,
} from './company-requests.schemas.ts';

// Requests belong to no company, so nothing here can use tenantQuery. Only
// operators, the public form, and the holder of an invitation reach it. The one
// thing read about users is whether an email has a login, and who the operators are.

export interface CompanyRequest {
  id: string;
  email: string;
  fromForm: boolean;
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
  phone: string | null;
  trade: string | null;
  teamSize: TeamSize | null;
  plan: Plan | null;
  message: string | null;
  status: CompanyRequestStatus;
  invitedAt: Date | null;
  inviteExpiresAt: Date | null;
  /** The email already has a login, so it cannot be invited. */
  hasLogin: boolean;
  createdAt: Date;
}

// The token's hash is left out on purpose.
const SELECT = `
  SELECT r.id, r.email, r.from_form AS "fromForm", r.first_name AS "firstName", r.last_name AS "lastName",
         r.company_name AS "companyName", r.phone, r.trade, r.team_size AS "teamSize", r.plan, r.message, r.status,
         r.invited_at AS "invitedAt", r.invite_expires_at AS "inviteExpiresAt",
         EXISTS (SELECT 1 FROM users u WHERE lower(u.email) = lower(r.email)) AS "hasLogin",
         r.created_at AS "createdAt"
    FROM company_requests r`;

/** Read on every call, so taking the flag away works at once. */
export async function isOperator(db: Queryable, userId: string): Promise<boolean> {
  const { rows } = await db.query('SELECT 1 FROM users WHERE id = $1 AND is_operator', [userId]);
  return rows.length > 0;
}

export async function operatorEmails(db: Queryable): Promise<string[]> {
  const { rows } = await db.query<{ email: string }>('SELECT email FROM users WHERE is_operator ORDER BY email');
  return rows.map((r) => r.email);
}

export async function list(db: Queryable, q: ListCompanyRequestsInput) {
  const where = q.status ? 'WHERE r.status = $1' : '';
  const params = q.status ? [q.status] : [];
  const count = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM company_requests r ${where}`, params);
  const { rows } = await db.query<CompanyRequest>(
    `${SELECT} ${where} ORDER BY r.created_at DESC, r.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, q.pageSize, offsetOf(q)],
  );
  return { items: rows, total: count.rows[0]!.n };
}

export async function findById(db: Queryable, id: string, { forUpdate = false } = {}): Promise<CompanyRequest | undefined> {
  const { rows } = await db.query<CompanyRequest>(`${SELECT} WHERE r.id = $1 ${forUpdate ? 'FOR UPDATE OF r' : ''}`, [id]);
  return rows[0];
}

/** Undefined if there already is a request with this email, which stays as it is. */
export async function insertFromForm(db: Queryable, r: AccessRequestInput): Promise<string | undefined> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO company_requests (from_form, email, first_name, last_name, company_name, phone, trade, team_size, plan, message)
     VALUES (true, $1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT ((lower(email))) DO NOTHING RETURNING id`,
    [
      r.email, r.firstName, r.lastName, r.companyName,
      r.phone ?? null, r.trade ?? null, r.teamSize ?? null, r.plan ?? null, r.message ?? null,
    ],
  );
  return rows[0]?.id;
}

/** The request with this email, made now if there was none. */
export async function findOrInsert(db: Queryable, email: string): Promise<string> {
  await db.query(
    'INSERT INTO company_requests (from_form, email) VALUES (false, $1) ON CONFLICT ((lower(email))) DO NOTHING',
    [email],
  );
  const { rows } = await db.query<{ id: string }>('SELECT id FROM company_requests WHERE lower(email) = lower($1)', [email]);
  return rows[0]!.id;
}

/** How many came in through the form over the last day. */
export async function countToday(db: Queryable): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM company_requests WHERE from_form AND created_at > now() - interval '1 day'`,
  );
  return rows[0]!.n;
}

/** Notes that the operators are about to be emailed. False when the daily limit is reached. */
export async function markNotified(db: Queryable, id: string, maxPerDay: number): Promise<boolean> {
  const { rowCount } = await db.query(
    `UPDATE company_requests SET notified_at = now()
      WHERE id = $1
        AND (SELECT count(*) FROM company_requests WHERE notified_at > now() - interval '1 day') < $2`,
    [id, maxPerDay],
  );
  return rowCount === 1;
}

/** Any earlier link stops working. */
export async function setInvitation(db: Queryable, id: string, i: { tokenHash: string; ttlDays: number }) {
  await db.query(
    `UPDATE company_requests
        SET status = 'invited', invited_at = now(), invite_token_hash = $2,
            invite_expires_at = now() + make_interval(days => $3)
      WHERE id = $1`,
    [id, i.tokenHash, i.ttlDays],
  );
}

export async function setStatus(db: Queryable, id: string, status: 'new' | 'declined') {
  await db.query(
    'UPDATE company_requests SET status = $2, invite_token_hash = NULL, invite_expires_at = NULL WHERE id = $1',
    [id, status],
  );
}

export type Invitation = Pick<CompanyRequest, 'id' | 'email' | 'firstName' | 'lastName' | 'companyName'>;

/** The invitation behind a link, while the link still works. */
export async function findInvitation(
  db: Queryable,
  tokenHash: string,
  { forUpdate = false } = {},
): Promise<Invitation | undefined> {
  const { rows } = await db.query<Invitation>(
    `SELECT id, email, first_name AS "firstName", last_name AS "lastName", company_name AS "companyName"
       FROM company_requests
      WHERE invite_token_hash = $1 AND status = 'invited' AND invite_expires_at > now()
      ${forUpdate ? 'FOR UPDATE' : ''}`,
    [tokenHash],
  );
  return rows[0];
}

/** Uses the invitation up. */
export async function markJoined(db: Queryable, id: string, companyId: string) {
  await db.query(
    `UPDATE company_requests
        SET status = 'joined', company_id = $2, invite_token_hash = NULL, invite_expires_at = NULL
      WHERE id = $1`,
    [id, companyId],
  );
}

export async function remove(db: Queryable, id: string): Promise<boolean> {
  const { rowCount } = await db.query('DELETE FROM company_requests WHERE id = $1', [id]);
  return rowCount === 1;
}
