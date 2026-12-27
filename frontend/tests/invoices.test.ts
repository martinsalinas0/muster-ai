import { describe, expect, it } from 'vitest';
import {
  dayFromNow,
  formatDate,
  invoicesHref,
  invoicesPath,
  parseQuantity,
  paymentText,
  parseTax,
  previewTotals,
  readInvoiceFilters,
  readInvoiceForm,
  readPaymentForm,
  shownStatus,
  startLines,
  taxText,
  type FullInvoice,
} from '../src/lib/invoices';
import type { Job } from '../src/lib/jobs';

const line = { key: 0, description: ' Labor ', quantity: '2.5', unitPrice: '99.99', taxable: true };
const values = { customerId: 'c', jobId: 'j', issuedOn: '2027-01-01', dueOn: '2027-01-31', taxMillipercent: '8.25', message: '' };

describe('dates', () => {
  it('are never shifted by the time zone', () => {
    expect(formatDate('2027-01-01')).toBe('Jan 1, 2027');
    expect(dayFromNow(0, new Date(2027, 0, 31, 23, 59))).toBe('2027-01-31');
    expect(dayFromNow(30, new Date(2027, 0, 31))).toBe('2027-03-02');
  });

  it('make an unpaid invoice past due the day after it is due', () => {
    const invoice = { status: 'sent' as const, dueOn: '2027-01-31' };
    expect(shownStatus(invoice, '2027-01-31')).toBe('sent');
    expect(shownStatus(invoice, '2027-02-01')).toBe('overdue');
    expect(shownStatus({ ...invoice, status: 'paid' }, '2027-02-01')).toBe('paid');
  });
});

describe('typed numbers', () => {
  it('reads quantities and tax rates', () => {
    for (const [text, n] of [['1', 1], ['2.5', 2.5], ['.25', 0.25], ['3.', 3]] as const) expect(parseQuantity(text)).toBe(n);
    for (const text of ['', '0', '-1', '1.005', '1e3', 'two', '10000']) expect(parseQuantity(text), text).toBeNull();
    for (const [text, n] of [['', 0], ['8.25', 8250], ['8.875 %', 8875], ['100', 100_000], ['.5', 500]] as const) {
      expect(parseTax(text), text).toBe(n);
    }
    for (const text of ['-1', '100.001', '8.12345', 'x']) expect(parseTax(text), text).toBeNull();
    expect(parseTax(taxText(8875))).toBe(8875);
  });

  it('adds up like the API, leaving out unfinished lines', () => {
    expect(previewTotals([line, { ...line, unitPrice: '' }], '8.25')).toEqual({
      subtotalCents: 24998,
      taxCents: 2062,
      totalCents: 27060,
    });
  });
});

it('taxes only the lines that are taxed', () => {
  const lines = [line, { ...line, quantity: '1', unitPrice: '100', taxable: false }];
  expect(previewTotals(lines, '8.25')).toEqual({ subtotalCents: 34998, taxCents: 2062, totalCents: 37060 });
  expect(previewTotals([{ ...line, taxable: false }], '8.25').taxCents).toBe(0);
});

describe('the invoice form', () => {
  it('sends what the API expects', () => {
    expect(readInvoiceForm(values, [line])).toEqual({
      body: {
        customerId: 'c',
        jobId: 'j',
        issuedOn: '2027-01-01',
        dueOn: '2027-01-31',
        taxMillipercent: 8250,
        depositCents: null,
        message: null,
        items: [{ description: 'Labor', quantity: 2.5, unitPriceCents: 9999, taxable: true }],
      },
    });
  });

  it('names each problem by its field', () => {
    const read = readInvoiceForm({ ...values, customerId: '', dueOn: '2026-01-01', taxMillipercent: 'x' }, [
      line,
      { key: 1, description: '', quantity: '0', unitPrice: '', taxable: true },
    ]);
    expect(Object.keys('errors' in read ? read.errors : {})).toEqual([
      'customerId',
      'dueOn',
      'taxMillipercent',
      'items.1.description',
      'items.1.quantity',
      'items.1.unitPriceCents',
    ]);
  });

  it('checks the deposit against the total', () => {
    const deposit = (depositCents: string) => readInvoiceForm({ ...values, depositCents }, [line]);
    expect(deposit('270.60')).toMatchObject({ body: { depositCents: 27060 } });
    for (const bad of ['270.61', '0', 'x']) expect(deposit(bad), bad).toHaveProperty('errors.depositCents');
  });

  it('starts from a job, or from the invoice being edited', () => {
    expect(startLines(undefined, { title: 'Leak', amountCents: 2000 } as Job)).toEqual([
      { key: 0, description: 'Leak', quantity: '1', unitPrice: '20.00', taxable: true },
    ]);
    const items = [{ description: 'Labor', quantity: 2.5, unitPriceCents: 9999, taxable: true, amountCents: 24998 }];
    expect(startLines({ items } as FullInvoice)).toEqual([{ ...line, description: 'Labor' }]);
  });
});

describe('the payment form', () => {
  it('takes part of what is owed, but not more', () => {
    const read = (amountCents: string, receivedOn = '2027-01-05', method = 'check') =>
      readPaymentForm({ amountCents, receivedOn, method, reference: ' 1042 ' }, 5000);
    expect(read('20')).toEqual({
      body: { amountCents: 2000, receivedOn: '2027-01-05', method: 'check', reference: '1042' },
    });
    expect(read('20', '2027-01-05', '')).toHaveProperty('errors.method');
    for (const bad of ['', '0', '50.01', '-1']) expect(read(bad), bad).toHaveProperty('errors.amountCents');
    expect(read('20', '')).toHaveProperty('errors.receivedOn');
  });
});

it('says how something was paid', () => {
  expect(paymentText({ method: 'check', reference: '1042' })).toBe('Check 1042');
  expect(paymentText({ method: 'bank_transfer', reference: null })).toBe('Bank transfer');
  expect(paymentText({ method: null, reference: null })).toBe('');
});

describe('filters', () => {
  it('survive a round trip and ignore nonsense', () => {
    const filters = { search: '#1001 & co', status: 'overdue' as const, page: 2 };
    const query = (href: string) => new URLSearchParams(href.split('?')[1]);
    expect(readInvoiceFilters(query(invoicesHref(filters)))).toEqual(filters);
    expect(readInvoiceFilters(query('?status=junk&page=0'))).toEqual({ search: '', status: '', page: 1 });
    expect(invoicesHref({})).toBe('/invoices');
  });

  it('send the time zone only when it matters', () => {
    expect(invoicesPath({ search: '', status: 'overdue', page: 1 }, 'UTC')).toBe('/invoices?status=overdue&timeZone=UTC');
    expect(invoicesPath({ search: '', status: 'paid_this_month', page: 1 }, 'UTC')).toBe('/invoices?status=paid_this_month&timeZone=UTC');
    expect(invoicesPath({ search: '', status: 'paid', page: 1 }, 'UTC')).toBe('/invoices?status=paid');
  });
});
