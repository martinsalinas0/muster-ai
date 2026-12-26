import { pool } from '../../db/pool.ts';
import { notFound } from '../../lib/errors.ts';
import { hashOpaqueToken } from '../../lib/tokens.ts';
import * as invoices from '../invoices/invoices.service.ts';
import * as quotes from '../quotes/quotes.service.ts';
import * as repo from './public.repo.ts';

/** The invoice a private link opens. Unknown, replaced, and voided links all look the same. */
export async function getInvoice(token: string) {
  const found = await repo.findInvoiceByLink(pool, hashOpaqueToken(token));
  if (!found) throw notFound('Invoice');
  return invoices.getForLink(found.company_id, found.id);
}

async function findQuote(token: string) {
  const found = await repo.findQuoteByLink(pool, hashOpaqueToken(token));
  if (!found) throw notFound('Quote');
  return found;
}

/** The quote a private link opens. */
export async function getQuote(token: string) {
  const found = await findQuote(token);
  return quotes.getForLink(found.company_id, found.id);
}

export async function answerQuote(token: string, answer: quotes.QuoteAnswer, revision: number) {
  const found = await findQuote(token);
  return quotes.answerForLink(found.company_id, found.id, answer, revision);
}
