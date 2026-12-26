import type { Queryable } from '../../db/pool.ts';

// --- Lookups without a login -------------------------------------------------
// The holder of a private link has no company yet, so this cannot use
// tenantQuery. It finds the company by a globally unique token hash;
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

export async function findQuoteByLink(db: Queryable, tokenHash: string): Promise<LinkedDocument | undefined> {
  const { rows } = await db.query<LinkedDocument>(
    `SELECT id, company_id FROM quotes WHERE link_token_hash = $1 AND status <> 'draft'`,
    [tokenHash],
  );
  return rows[0];
}
