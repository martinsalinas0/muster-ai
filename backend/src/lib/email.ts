import { env } from '../config/env.ts';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** The words to click on. Without it, the sentence before the link is the link. */
  linkText?: string;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

/**
 * The same email as a web page. "See it here:" with one of the app's own
 * addresses on the next line becomes a link; no other address does.
 */
export function emailHtml({ text, linkText }: Pick<EmailMessage, 'text' | 'linkText'>, appUrl: string = env.appUrl): string {
  const paragraphs = text.split('\n\n').map((paragraph) => {
    const lines = paragraph.split('\n');
    const url = lines.at(-1)!;
    const label = lines.at(-2);
    if (label?.endsWith(':') && url.startsWith(`${appUrl}/`) && !/\s/.test(url)) {
      const link = `<a href="${escapeHtml(url)}">${escapeHtml(linkText ?? label.slice(0, -1))}</a>`;
      const before = lines.slice(0, -2).map(escapeHtml);
      return [...before, linkText ? `${escapeHtml(label)} ${link}` : link].join('<br>');
    }
    return lines.map(escapeHtml).join('<br>');
  });
  const body = paragraphs.map((p) => `<p>${p}</p>`).join('');
  return `<!doctype html><html lang="en"><body style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5">${body}</body></html>`;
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
    body: JSON.stringify({
      from: config.from,
      to: [message.to],
      subject: message.subject,
      // Mail programs show the page; the plain text is for those that cannot.
      text: message.text,
      html: emailHtml(message),
    }),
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
