import type { Queryable } from '../db/pool.ts';
import { tenantQuery } from '../db/tenant.ts';
import { env } from '../config/env.ts';
import { tooManyEmails } from './errors.ts';

// Emails to customers name the company, which anyone can choose when signing
// up. So the name is cleaned, no other typed text goes in, and there are limits.

export const MAX_PER_COMPANY_PER_DAY = 50;
/** Visits are counted apart, so a busy day of jobs never stops an invoice. */
export const MAX_VISIT_EMAILS_PER_DAY = 100;
/** For one invoice, quote, or job. */
export const MAX_PER_DOCUMENT_PER_DAY = 5;

export type CustomerEmailKind = 'document' | 'visit';

/**
 * The company's name, safe to put in an email: nothing that a mail program
 * could turn into a link, no line breaks or invisible characters, and short.
 */
export function safeCompanyName(name: string): string {
  const clean = name
    .normalize('NFKC')
    .replace(/[^\p{L}\p{M}\p{N} &'(),.-]/gu, ' ')
    // "Smith Co." keeps its dot, "smith.com" does not.
    .replace(/\.(?=\S)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  return /[\p{L}\p{N}]/u.test(clean) ? clean : 'Your service company';
}

/** Notes that an email is about to go out, or throws 429 when over a limit. Returns the note's id. */
export async function recordCustomerEmail(
  db: Queryable,
  companyId: string,
  documentId: string,
  kind: CustomerEmailKind = 'document',
): Promise<string> {
  const { rows } = await tenantQuery<{ company: number; document: number }>(
    db,
    companyId,
    `SELECT count(*)::int AS company, count(*) FILTER (WHERE document_id = $2)::int AS document
     FROM customer_emails WHERE company_id = $1 AND kind = $3 AND created_at > now() - interval '1 day'`,
    [documentId, kind],
  );
  const max = kind === 'visit' ? MAX_VISIT_EMAILS_PER_DAY : MAX_PER_COMPANY_PER_DAY;
  const sent = rows[0]!;
  if (sent.document >= MAX_PER_DOCUMENT_PER_DAY || sent.company >= max) throw tooManyEmails();
  const inserted = await tenantQuery<{ id: string }>(
    db,
    companyId,
    'INSERT INTO customer_emails (company_id, document_id, kind) VALUES ($1, $2, $3) RETURNING id',
    [documentId, kind],
  );
  return inserted.rows[0]!.id;
}

/** An email that never left must not count towards the limits. */
export async function forgetCustomerEmail(db: Queryable, companyId: string, id: string) {
  await tenantQuery(db, companyId, 'DELETE FROM customer_emails WHERE company_id = $1 AND id = $2', [id]);
}

/** After "#", the token is never sent to a server or saved in its logs. */
export const privateLink = (page: 'invoice' | 'quote' | 'job-report', token: string) => `${env.appUrl}/${page}#token=${token}`;

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const day = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export const moneyText = (cents: number) => dollars.format(cents / 100);
export const dateText = (date: string) => day.format(new Date(`${date}T00:00:00Z`));

export const sentByMuster = (company: string) =>
  `Muster sent this email for ${company}. Replies are not read: contact them directly with any questions. If you do not know them, you can ignore this email.`;

export const closingLines = (company: string, what: 'invoice' | 'quote' | 'report') => [
  `Anyone who has this link can see the ${what}, so share it with care.`,
  sentByMuster(company),
];
