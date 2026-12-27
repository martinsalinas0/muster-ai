import { describe, expect, it } from 'vitest';
import { quotesHref, quotesPath, readQuoteFilters, readQuoteForm, shownQuoteStatus } from '../src/lib/quotes';

const line = { key: 0, description: ' Labor ', quantity: '2.5', unitPrice: '99.99', taxable: false };
const values = {
  customerId: 'c',
  title: ' New heater ',
  issuedOn: '2027-01-01',
  expiresOn: '2027-01-31',
  taxMillipercent: '8.25',
  depositCents: '50',
  message: 'One\r\nTwo ',
};

it('expires the day after its last day, unless it was answered', () => {
  const quote = { status: 'sent' as const, expiresOn: '2027-01-31' };
  expect(shownQuoteStatus(quote, '2027-01-31')).toBe('sent');
  expect(shownQuoteStatus(quote, '2027-02-01')).toBe('expired');
  expect(shownQuoteStatus({ ...quote, status: 'accepted' }, '2027-02-01')).toBe('accepted');
});

describe('the quote form', () => {
  it('sends what the API expects', () => {
    expect(readQuoteForm(values, [line])).toEqual({
      body: {
        customerId: 'c',
        placeId: null,
        title: 'New heater',
        issuedOn: '2027-01-01',
        expiresOn: '2027-01-31',
        taxMillipercent: 8250,
        discountCents: 0,
        depositCents: 5000,
        message: 'One\nTwo',
        items: [{ description: 'Labor', quantity: 2.5, unitPriceCents: 9999, taxable: false }],
      },
    });
  });

  it('names each problem by its field', () => {
    const read = readQuoteForm({ ...values, customerId: '', title: ' ', expiresOn: '2026-01-01', depositCents: '999' }, [line]);
    expect(Object.keys('errors' in read ? read.errors : {})).toEqual(['customerId', 'title', 'expiresOn', 'depositCents']);
  });
});

describe('filters', () => {
  it('survive a round trip and ignore nonsense', () => {
    const filters = { search: '#1001 & co', status: 'expired' as const, page: 2 };
    const query = (href: string) => new URLSearchParams(href.split('?')[1]);
    expect(readQuoteFilters(query(quotesHref(filters)))).toEqual(filters);
    expect(readQuoteFilters(query('?status=void&page=0'))).toEqual({ search: '', status: '', page: 1 });
    expect(quotesHref({})).toBe('/quotes');
  });

  it('send the time zone only when it matters', () => {
    expect(quotesPath({ search: '', status: 'expired', page: 1 }, 'UTC')).toBe('/quotes?status=expired&timeZone=UTC');
    expect(quotesPath({ search: '', status: 'sent', page: 1 }, 'UTC')).toBe('/quotes?status=sent');
  });
});
