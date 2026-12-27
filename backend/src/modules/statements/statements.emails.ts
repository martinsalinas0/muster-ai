import { dateText, moneyText, safeCompanyName, sentByMuster } from '../../lib/customer-emails.ts';
import type { EmailMessage } from '../../lib/email.ts';
import type { StatementLine } from './statements.repo.ts';

const MAX_LINES = 50;

/** Only numbers, dates, amounts, and the cleaned company name: never other typed text. */
export function statementEmail(to: string, companyName: string, lines: StatementLine[], owedCents: number): EmailMessage {
  const company = safeCompanyName(companyName);
  const more = lines.length - MAX_LINES;
  return {
    to,
    subject: `Statement from ${company}`,
    text: [
      `This is what you still owe ${company}.`,
      [
        ...lines
          .slice(0, MAX_LINES)
          .map((l) => `Invoice #${l.number}, ${l.isPastDue ? 'was due' : 'due'} ${dateText(l.dueOn)}: ${moneyText(l.owedCents)}`),
        ...(more > 0 ? [`And ${more} more`] : []),
      ].join('\n'),
      `Total owed: ${moneyText(owedCents)}`,
      'If you already paid, thank you, and please ignore this email.',
      sentByMuster(company),
    ].join('\n\n'),
  };
}
