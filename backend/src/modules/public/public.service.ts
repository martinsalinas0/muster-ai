import { pool } from '../../db/pool.ts';
import { notFound } from '../../lib/errors.ts';
import { hashOpaqueToken } from '../../lib/tokens.ts';
import * as invoices from '../invoices/invoices.service.ts';
import * as repo from './public.repo.ts';

/** The invoice a private link opens. Unknown, replaced, and voided links all look the same. */
export async function getInvoice(token: string) {
  const found = await repo.findInvoiceByLink(pool, hashOpaqueToken(token));
  if (!found) throw notFound('Invoice');
  return invoices.getForLink(found.company_id, found.id);
}
