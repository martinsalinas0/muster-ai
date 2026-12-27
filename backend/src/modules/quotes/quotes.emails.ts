import { env } from '../../config/env.ts';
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
    linkText: 'View quote',
    text: [
      `${company} sent you quote #${quote.number}.`,
      [
        `Total: ${moneyText(quote.totalCents)}`,
        ...(quote.depositCents ? [`Deposit to start: ${moneyText(quote.depositCents)}`] : []),
        `Valid until: ${dateText(quote.expiresOn)}`,
      ].join('\n'),
      `To review the quote and accept or decline it, click here:\n${privateLink('quote', token)}`,
      ...closingLines(company, 'quote'),
    ].join('\n\n'),
  };
}

/** For a quote that still waits for an answer. Asks once more, without pressing. */
export function quoteReminderEmail(
  to: string,
  companyName: string,
  quote: Pick<Quote, 'number' | 'totalCents' | 'expiresOn'>,
  token: string,
): EmailMessage {
  const company = safeCompanyName(companyName);
  return {
    to,
    subject: `Reminder: quote #${quote.number} from ${company}`,
    linkText: 'View quote',
    text: [
      `${company} is waiting for your answer to quote #${quote.number}.`,
      `Total: ${moneyText(quote.totalCents)}\nValid until: ${dateText(quote.expiresOn)}`,
      `To review the quote and accept or decline it, click here:\n${privateLink('quote', token)}`,
      ...closingLines(company, 'quote'),
    ].join('\n\n'),
  };
}

/** Tells an owner or admin what a customer answered. No names or other typed text; the link needs a login. */
export function quoteAnsweredEmail(
  to: string,
  quote: Pick<Quote, 'id' | 'number' | 'totalCents'>,
  answer: 'accepted' | 'declined',
): EmailMessage {
  return {
    to,
    subject: `Quote #${quote.number} was ${answer}`,
    text: [
      `Your customer ${answer} quote #${quote.number} for ${moneyText(quote.totalCents)}.`,
      answer === 'accepted'
        ? 'Its job was created. Nobody is assigned to it yet.'
        : 'No job was created. If you edit the quote, you can send it again.',
      `See it here:\n${env.appUrl}/quotes/${quote.id}`,
    ].join('\n\n'),
  };
}
