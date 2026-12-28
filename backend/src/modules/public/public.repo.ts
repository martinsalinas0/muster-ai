import type { Queryable } from '../../db/pool.ts';

// --- Lookups without a login -------------------------------------------------
// The holder of a private link has no company yet, so this cannot use
// tenantQuery. It finds the company by a globally unique token hash, or by the
// globally unique code of its request link;
// everything after it is scoped to that company.

export interface LinkedDocument {
  id: string;
  company_id: string;
}

export async function findInvoiceByLink(db: Queryable, tokenHash: string): Promise<LinkedDocument | undefined> {
  const { rows } = await db.query<LinkedDocument>(
    `SELECT id, company_id FROM invoices WHERE link_token_hash = $1 AND status <> 'void'`,
    [tokenHash],
  );
  return rows[0];
}

/** The completed job whose report this link shows. */
export async function findJobByReportLink(db: Queryable, tokenHash: string): Promise<LinkedDocument | undefined> {
  const { rows } = await db.query<LinkedDocument>(
    `SELECT id, company_id FROM jobs WHERE report_token_hash = $1 AND status = 'completed'`,
    [tokenHash],
  );
  return rows[0];
}

/** The company whose public request link this is, while the link is on. */
export async function findCompanyByRequestCode(db: Queryable, code: string): Promise<string | undefined> {
  const { rows } = await db.query<{ id: string }>('SELECT id FROM companies WHERE request_code = $1 AND request_link_on', [code]);
  return rows[0]?.id;
}

export async function findQuoteByLink(db: Queryable, tokenHash: string): Promise<LinkedDocument | undefined> {
  const { rows } = await db.query<LinkedDocument>(
    `SELECT id, company_id FROM quotes WHERE link_token_hash = $1 AND status <> 'draft'`,
    [tokenHash],
  );
  return rows[0];
}
