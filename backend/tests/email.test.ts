import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.ts';
import { sendViaResend } from '../src/lib/email.ts';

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
    });
  });

  it('fails without repeating the message or the key', async () => {
    const attempt = sendViaResend(message, config, async () => new Response('secret-link re_test', { status: 403 }));
    await expect(attempt).rejects.toThrow('Resend refused the email with status 403');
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
