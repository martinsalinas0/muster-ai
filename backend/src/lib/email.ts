import { env } from '../config/env.ts';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 8_000;

/** Sends one email through Resend. Throws without including the message. */
export async function sendViaResend(
  message: EmailMessage,
  config: { apiKey: string; from: string },
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const res = await fetchImpl(RESEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
      // Resend rejects requests without a User-Agent.
      'User-Agent': 'muster-api/1.0',
    },
    body: JSON.stringify({ from: config.from, to: [message.to], subject: message.subject, text: message.text }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Resend refused the email with status ${res.status}`);
}

/** Emails "sent" while running tests, which never send real ones. */
export const sentEmails: EmailMessage[] = [];

export const mailer = {
  async send(message: EmailMessage): Promise<void> {
    if (env.isTest) {
      sentEmails.push(message);
      return;
    }
    if (env.resendApiKey && env.emailFrom) {
      await sendViaResend(message, { apiKey: env.resendApiKey, from: env.emailFrom });
      return;
    }
    // Development only: production refuses to start without a key.
    console.log(`[email not sent: RESEND_API_KEY is not set]\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`);
  },
};
