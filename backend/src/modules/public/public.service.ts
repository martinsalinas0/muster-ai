import { pool } from '../../db/pool.ts';
import { notFound } from '../../lib/errors.ts';
import { hashOpaqueToken } from '../../lib/tokens.ts';
import { findDetails } from '../company/company.repo.ts';
import * as invoices from '../invoices/invoices.service.ts';
import * as jobReports from '../job-reports/job-reports.service.ts';
import * as quotes from '../quotes/quotes.service.ts';
import { createFromLink } from '../work-requests/work-requests.service.ts';
import type { PublicWorkRequestInput } from '../work-requests/work-requests.schemas.ts';
import * as repo from './public.repo.ts';

/** The invoice a private link opens. Unknown, replaced, and voided links all look the same. */
export async function getInvoice(token: string) {
  const found = await repo.findInvoiceByLink(pool, hashOpaqueToken(token));
  if (!found) throw notFound('Invoice');
  return invoices.getForLink(found.company_id, found.id);
}

async function findReport(token: string) {
  const found = await repo.findJobByReportLink(pool, hashOpaqueToken(token));
  if (!found) throw notFound('Report');
  return found;
}

/** What was done on the job a private link opens. */
export async function getJobReport(token: string) {
  const found = await findReport(token);
  return jobReports.get(found.company_id, found.id);
}

export async function getJobReportPhoto(token: string, index: number) {
  const found = await findReport(token);
  return jobReports.readPhoto(found.company_id, found.id, index);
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

/** An unknown, replaced, or switched off link all look the same. */
async function findRequestCompany(code: string) {
  const companyId = await repo.findCompanyByRequestCode(pool, code);
  if (!companyId) throw notFound('Link');
  return companyId;
}

/** Whose form this is, for the top of the page. */
export async function getRequestForm(code: string) {
  const { name, phone, logo } = (await findDetails(pool, await findRequestCompany(code)))!;
  return { name, phone, logo };
}

export const requestWork = async (input: PublicWorkRequestInput) =>
  createFromLink(await findRequestCompany(input.code), input);
