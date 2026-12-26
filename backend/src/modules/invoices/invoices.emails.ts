import { closingLines, dateText, moneyText, privateLink, safeCompanyName } from '../../lib/customer-emails.ts';
import type { EmailMessage } from '../../lib/email.ts';
import type { Invoice } from './invoices.repo.ts';

/** Only the number, the amounts, and the cleaned company name: never other typed text. */
export function invoiceEmail(
  to: string,
  companyName: string,
  invoice: Pick<Invoice, 'number' | 'status' | 'totalCents' | 'paidCents' | 'depositCents' | 'dueOn'>,
  token: string,
): EmailMessage {
  const company = safeCompanyName(companyName);
  const deposit = Math.max(0, (invoice.depositCents ?? 0) - invoice.paidCents);
  const due = [
    `Amount due: ${moneyText(invoice.totalCents - invoice.paidCents)}`,
    ...(deposit > 0 ? [`Deposit to start: ${moneyText(deposit)}`] : []),
    `Due date: ${dateText(invoice.dueOn)}`,
  ];
  return {
    to,
    subject: `Invoice #${invoice.number} from ${company}`,
    text: [
      `${company} sent you invoice #${invoice.number}.`,
      invoice.status === 'paid'
        ? `Total: ${moneyText(invoice.totalCents)}\nThis invoice is paid. Thank you.`
        : due.join('\n'),
      `See it here:\n${privateLink('invoice', token)}`,
      ...closingLines(company, 'invoice'),
    ].join('\n\n'),
  };
}
