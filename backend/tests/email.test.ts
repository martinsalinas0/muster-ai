import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.ts';
import { quoteAnsweredEmail, quoteEmail } from '../src/modules/quotes/quotes.emails.ts';
import { resetLinkEmail } from '../src/modules/auth/auth.emails.ts';
import { emailHtml, sendViaResend } from '../src/lib/email.ts';

const message = { to: 'pat@example.test', subject: 'Hello', text: 'secret-link' };
const config = { apiKey: 're_test', from: 'Muster <no-reply@example.test>' };

describe('sendViaResend', () => {
  it('sends the request Resend expects', async () => {
    const calls: { url: unknown; init: RequestInit }[] = [];
    await sendViaResend(message, config, async (url, init) => {
      calls.push({ url, init: init! });
      return new Response('{"id":"1"}', { status: 200 });
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://api.resend.com/emails');
    expect(calls[0]!.init.method).toBe('POST');
    const headers = new Headers(calls[0]!.init.headers);
    expect(headers.get('authorization')).toBe('Bearer re_test');
    expect(headers.get('user-agent')).toBeTruthy();
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      from: config.from,
      to: ['pat@example.test'],
      subject: 'Hello',
      text: 'secret-link',
      html: emailHtml({ text: 'secret-link' }),
    });
  });

  it('fails without repeating the message or the key', async () => {
    const attempt = sendViaResend(message, config, async () => new Response('secret-link re_test', { status: 403 }));
    await expect(attempt).rejects.toThrow('Resend refused the email with status 403');
  });
});

describe('emailHtml', () => {
  const APP = 'http://localhost:3000';
  const hrefs = (html: string) => [...html.matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)].map((m) => [m[1], m[2]]);

  it('turns the link of every kind of email into a hyperlink', () => {
    const quote = { id: 'q1', number: 1001, totalCents: 500, depositCents: null, expiresOn: '2027-01-31' };
    expect(emailHtml(quoteEmail('a@b.test', 'Co', quote, 'tok'), APP)).toContain(
      `<p>To review the quote and accept or decline it, click here: <a href="${APP}/quote#token=tok">View quote</a></p>`,
    );
    expect(hrefs(emailHtml(quoteAnsweredEmail('a@b.test', quote, 'accepted'), APP))).toEqual([
      [`${APP}/quotes/q1`, 'See it here'],
    ]);
    expect(hrefs(emailHtml(resetLinkEmail('a@b.test', 'tok'), APP))).toEqual([
      [`${APP}/reset-password#token=tok`, 'Choose a new password here'],
    ]);
  });

  it('keeps line breaks, escapes text, and links nowhere else', () => {
    expect(emailHtml({ text: 'Total: $5\nDue: today' }, APP)).toContain('<p>Total: $5<br>Due: today</p>');
    expect(emailHtml({ text: 'Smith & <b>"Sons"</b>' }, APP)).toContain('Smith &amp; &lt;b&gt;&quot;Sons&quot;&lt;/b&gt;');
    for (const url of ['https://evil.test/x', `${APP}.evil.test/x`, 'javascript:alert(1)']) {
      expect(emailHtml({ text: `See it here:\n${url}` }, APP)).not.toContain('<a ');
    }
  });
});

describe('production configuration', () => {
  const base = { DATABASE_URL: 'postgres://h/muster', JWT_ACCESS_SECRET: 'x'.repeat(32) };
  const email = { RESEND_API_KEY: 're_x', EMAIL_FROM: 'a@b.test', APP_URL: 'https://app.example.test/', CORS_ORIGINS: 'https://app.example.test' };

  it('is required in production', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/RESEND_API_KEY[^]*EMAIL_FROM[^]*APP_URL/);
    expect(() => loadEnv({ ...base, ...email, NODE_ENV: 'production', APP_URL: '' })).toThrow(/APP_URL: required/);
    expect(loadEnv({ ...base, ...email, NODE_ENV: 'production' }).appUrl).toBe('https://app.example.test');
  });

  it('refuses an app address without https, and missing browser origins', () => {
    const production = { ...base, ...email, NODE_ENV: 'production' };
    expect(() => loadEnv({ ...production, APP_URL: 'http://app.example.test' })).toThrow(/APP_URL: must be an https/);
    expect(() => loadEnv({ ...production, CORS_ORIGINS: '' })).toThrow(/CORS_ORIGINS: required/);
    expect(loadEnv(production).corsOrigins).toEqual(['https://app.example.test']);
    expect(loadEnv({ ...base, NODE_ENV: 'development' }).corsOrigins).toEqual(['http://localhost:3000']);
  });

  it('is optional in development, where a key also needs a sender', () => {
    const env = loadEnv({ ...base, NODE_ENV: 'development', RESEND_API_KEY: '' });
    expect(env.resendApiKey).toBeUndefined();
    expect(env.appUrl).toBe('http://localhost:3000');
    expect(() => loadEnv({ ...base, NODE_ENV: 'development', RESEND_API_KEY: 're_x' })).toThrow(/EMAIL_FROM: required/);
    expect(() => loadEnv({ ...base, NODE_ENV: 'development', APP_URL: 'javascript:alert(1)' })).toThrow(/APP_URL/);
  });
});
