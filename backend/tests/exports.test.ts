import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { money, toCsv } from '../src/lib/csv.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

let owner: Session;
let other: Session;
let numbers: Record<'paid' | 'open' | 'void' | 'draft' | 'late', number>;

const get = (path: string, who: Session = owner) => request(app).get(`/exports/${path}`).set(bearer(who));
const YEAR = 'from=2026-01-01&to=2026-12-31';
/** The rows of an answer, without the header. Only for files without quoted line breaks. */
async function rows(path: string, who: Session = owner) {
  const res = await get(path, who);
  expect(res.status, res.text).toBe(200);
  return res.text.slice(1).trimEnd().split('\r\n').slice(1);
}

beforeAll(async () => {
  [owner, other] = [await registerCompany('exports'), await registerCompany('otherexports')];
  const send = async (who: Session, method: 'post' | 'patch', path: string, body: object = {}) => {
    const res = await request(app)[method](path).set(bearer(who)).send(body);
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    return res.body.data;
  };
  const customer = await send(owner, 'post', '/customers', {
    businessName: '=HYPERLINK("http://bad.test")', firstName: 'Zoë', lastName: 'O, Neil', phone: '+1 555', notes: 'SECRETNOTE',
  });
  const invoice = async (issuedOn: string, who = owner, customerId = customer.id) =>
    send(who, 'post', '/invoices', {
      customerId, issuedOn, dueOn: '2027-01-31', taxMillipercent: 10_000,
      items: [
        { description: 'Labor, 2 people', quantity: 1.5, unitPriceCents: 10_001 },
        { description: 'Permit', quantity: 1, unitPriceCents: 5000, taxable: false },
      ],
    });
  const [paid, open, voided, draft, late] = [
    await invoice('2026-01-01'), await invoice('2026-12-31'), await invoice('2026-06-01'), await invoice('2026-06-02'), await invoice('2027-01-01'),
  ];
  numbers = { paid: paid.number, open: open.number, void: voided.number, draft: draft.number, late: late.number };
  for (const i of [paid, open, voided, late]) await send(owner, 'post', `/invoices/${i.id}/send`);
  await send(owner, 'post', `/invoices/${voided.id}/void`);
  const pay = (id: string, amountCents: number, receivedOn: string, more: object) =>
    send(owner, 'post', `/invoices/${id}/payments`, { amountCents, receivedOn, ...more });
  await pay(paid.id, paid.totalCents, '2026-12-31', { method: 'check', reference: '1042' });
  await pay(open.id, 1050, '2027-01-01', { method: 'bank_transfer' });

  const theirs = await insertRow('customers', { company_id: other.companyId, first_name: 'Theirs' });
  const foreign = await invoice('2026-06-01', other, theirs);
  await send(other, 'post', `/invoices/${foreign.id}/send`);
});

describe('the files for the accountant', () => {
  const name = `"'=HYPERLINK(""http://bad.test"")"`;

  it('list invoices by date, with void ones marked and counting as nothing', async () => {
    expect(await rows(`invoices?${YEAR}`)).toEqual([
      `${numbers.paid},2026-01-01,2027-01-31,${name},Paid,200.02,0.00,15.00,215.02,215.02,0.00`,
      `${numbers.open},2026-12-31,2027-01-31,${name},Unpaid,200.02,0.00,15.00,215.02,10.50,204.52`,
      `${numbers.void},2026-06-01,2027-01-31,${name},Void,0.00,0.00,0.00,0.00,0.00,0.00`,
    ]);
  });

  it('list every line', async () => {
    const lines = await rows(`invoice-lines?${YEAR}`);
    expect(lines).toHaveLength(6);
    expect(lines.slice(0, 2)).toEqual([
      `${numbers.paid},2026-01-01,${name},Paid,"Labor, 2 people",1.5,100.01,150.02,Yes`,
      `${numbers.paid},2026-01-01,${name},Paid,Permit,1,50.00,50.00,No`,
    ]);
    expect(lines.at(-1)).toMatch(/,Void,Permit,1,50\.00,0\.00,No$/);
  });

  it('list payments by the day they were received', async () => {
    expect(await rows(`payments?${YEAR}`)).toEqual([`2026-12-31,${numbers.paid},${name},215.02,Check,1042`]);
    expect(await rows('payments?from=2027-01-01&to=2027-01-01')).toEqual([`2027-01-01,${numbers.open},${name},10.50,Bank transfer,`]);
  });

  it('list customers without the notes, ready for a spreadsheet', async () => {
    const res = await get('customers');
    expect(res.text.startsWith('\uFEFFName,')).toBe(true);
    expect(res.text).toContain(`${name},Zoë,"O, Neil",${name},,'+1 555,,,,,`);
    expect(res.text).not.toContain('SECRETNOTE');
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe('attachment; filename="customers.csv"');
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('never hold another company', async () => {
    for (const path of [`invoices?${YEAR}`, `invoice-lines?${YEAR}`, `payments?${YEAR}`, 'customers']) {
      expect((await get(path)).text).not.toContain('Theirs');
      expect((await get(path, other)).text).not.toContain('HYPERLINK');
    }
    expect(await rows(`invoices?${YEAR}`, other)).toHaveLength(1);
  });

  it('are for owners and admins', async () => {
    expect((await get('customers', await createUserAndLogin(owner.companyId, 'admin'))).status).toBe(200);
    for (const role of ['employee', 'contractor', 'customer'] as const) {
      const who = await createUserAndLogin(owner.companyId, role);
      for (const path of [`invoices?${YEAR}`, 'customers']) expect((await get(path, who)).status).toBe(403);
    }
    expect((await request(app).get('/exports/customers')).status).toBe(401);
  });

  it('refuse dates that make no sense', async () => {
    for (const path of [
      'invoices', 'invoices?from=2026-01-01', 'invoices?from=2026-02-01&to=2026-01-31', 'invoices?from=2026-02-30&to=2026-03-01',
      'invoices?from=2024-01-01&to=2026-01-02', `customers?${YEAR}`, `secrets?${YEAR}`, `invoices?${YEAR}&companyId=x`,
    ]) expect((await get(path)).status, path).toBe(400);
    expect((await get('invoices?from=2024-01-01&to=2026-01-01')).status).toBe(200);
  });
});

it('writes text that a spreadsheet cannot run', () => {
  const texts = ['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', ' =1', 'a=1', 'two\nlines', 'say "hi"'];
  expect(toCsv([texts])).toBe(`\uFEFF'=1+1,'+1,'-1,'@SUM(A1),'\t=1,' =1,a=1,"two\nlines","say ""hi"""\r\n`);
  expect(toCsv([[money(123_456), money(5), 1.5, null]])).toBe('\uFEFF1234.56,0.05,1.5,\r\n');
});
