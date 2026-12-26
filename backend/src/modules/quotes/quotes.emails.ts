import { closingLines, dateText, moneyText, privateLink, safeCompanyName } from '../../lib/customer-emails.ts';
import type { EmailMessage } from '../../lib/email.ts';
import type { Quote } from './quotes.repo.ts';

/** Only the number, the amounts, and the cleaned company name: never other typed text. */
export function quoteEmail(
  to: string,
  companyName: string,
  quote: Pick<Quote, 'number' | 'totalCents' | 'depositCents' | 'expiresOn'>,
  token: string,
): EmailMessage {
  const company = safeCompanyName(companyName);
  return {
    to,
    subject: `Quote #${quote.number} from ${company}`,
    text: [
      `${company} sent you quote #${quote.number}.`,
      [
        `Total: ${moneyText(quote.totalCents)}`,
        ...(quote.depositCents ? [`Deposit to start: ${moneyText(quote.depositCents)}`] : []),
        `Valid until: ${dateText(quote.expiresOn)}`,
      ].join('\n'),
      `See it, and accept or decline it, here:\n${privateLink('quote', token)}`,
      ...closingLines(company, 'quote'),
    ].join('\n\n'),
  };
}
