import { closingLines, dateText, moneyText, privateLink, safeCompanyName } from '../../lib/customer-emails.ts';
import type { EmailMessage } from '../../lib/email.ts';
import type { Invoice } from './invoices.repo.ts';

/** Only the number, the amounts, and the cleaned company name: never other typed text. */
export function invoiceEmail(
  to: string,
  companyName: string,
  invoice: Pick<Invoice, 'number' | 'status' | 'totalCents' | 'dueOn'>,
  token: string,
): EmailMessage {
  const company = safeCompanyName(companyName);
  return {
    to,
    subject: `Invoice #${invoice.number} from ${company}`,
    text: [
      `${company} sent you invoice #${invoice.number}.`,
      invoice.status === 'paid'
        ? `Total: ${moneyText(invoice.totalCents)}\nThis invoice is paid. Thank you.`
        : `Amount due: ${moneyText(invoice.totalCents)}\nDue date: ${dateText(invoice.dueOn)}`,
      `See it here:\n${privateLink('invoice', token)}`,
      ...closingLines(company, 'invoice'),
    ].join('\n\n'),
  };
}
