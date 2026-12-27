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

/** For an invoice that is past due. Polite, because a payment may have crossed it. */
export function reminderEmail(
  to: string,
  companyName: string,
  invoice: Pick<Invoice, 'number' | 'totalCents' | 'paidCents' | 'dueOn'>,
  token: string,
): EmailMessage {
  const company = safeCompanyName(companyName);
  return {
    to,
    subject: `Reminder: invoice #${invoice.number} from ${company}`,
    text: [
      `This is a friendly reminder that invoice #${invoice.number} from ${company} was due on ${dateText(invoice.dueOn)}.`,
      `Still owed: ${moneyText(invoice.totalCents - invoice.paidCents)}`,
      `See it here:\n${privateLink('invoice', token)}`,
      'If you already paid, thank you, and please ignore this email.',
      ...closingLines(company, 'invoice'),
    ].join('\n\n'),
  };
}
