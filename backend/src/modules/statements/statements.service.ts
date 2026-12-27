import type { AuthContext } from '../../auth/roles.ts';
import { pool, withTransaction, type Queryable } from '../../db/pool.ts';
import { forgetCustomerEmail, recordCustomerEmail } from '../../lib/customer-emails.ts';
import { mailer } from '../../lib/email.ts';
import { conflict, emailFailed, notFound } from '../../lib/errors.ts';
import { findDetails } from '../company/company.repo.ts';
import { statementEmail } from './statements.emails.ts';
import * as repo from './statements.repo.ts';

async function load(db: Queryable, companyId: string, customerId: string, timeZone: string, options = {}) {
  const customer = await repo.findCustomer(db, companyId, customerId, options);
  if (!customer) throw notFound('Customer');
  const invoices = await repo.listOwed(db, companyId, customerId, timeZone);
  const sum = (lines: repo.StatementLine[]) => lines.reduce((total, line) => total + line.owedCents, 0);
  return {
    company: (await findDetails(db, companyId))!,
    customer,
    invoices,
    owedCents: sum(invoices),
    pastDueCents: sum(invoices.filter((line) => line.isPastDue)),
  };
}

/** Everything one customer owes today. */
export const get = ({ companyId }: AuthContext, customerId: string, timeZone: string) =>
  load(pool, companyId, customerId, timeZone);

/** Emails it. Without links: a new one would switch off those already sent for each invoice. */
export async function email({ companyId }: AuthContext, customerId: string, to: string, timeZone: string) {
  const { noteId, message } = await withTransaction(async (client) => {
    const { company, invoices, owedCents } = await load(client, companyId, customerId, timeZone, { forUpdate: true });
    if (invoices.length === 0) throw conflict('This customer owes nothing');
    const noteId = await recordCustomerEmail(client, companyId, customerId);
    return { noteId, message: statementEmail(to, company.name, invoices, owedCents) };
  });
  try {
    await mailer.send(message);
  } catch (err) {
    console.error('Could not email a statement', err);
    await forgetCustomerEmail(pool, companyId, noteId);
    throw emailFailed();
  }
  return { emailedTo: to };
}
