import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

// One transparent pixel.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const LOGO = `data:image/png;base64,${PNG}`;

let owner: Session;
let other: Session;
beforeAll(async () => {
  owner = await registerCompany('det-a');
  other = await registerCompany('det-b');
});

const patch = (body: object, s = owner) => request(app).patch('/auth/company').set(bearer(s)).send(body);
const get = (s: Session) => request(app).get('/auth/company').set(bearer(s));

describe('company details', () => {
  it('are saved, cleared, and shown on invoices', async () => {
    const res = await patch({ address: ' 1 Main St\nAustin ', phone: '512-555-0100', email: 'Office@Det-a.test', logo: LOGO });
    expect(res.status).toBe(200);
    const details = { name: 'det-a Services', address: '1 Main St\nAustin', phone: '512-555-0100', email: 'office@det-a.test', logo: LOGO };
    expect(res.body.data).toEqual({ id: owner.companyId, ...details, emailAdminsOnQuoteAnswer: false });
    expect((await get(owner)).body.data).toEqual({ id: owner.companyId, ...details, emailAdminsOnQuoteAnswer: false });

    const customerId = await insertRow('customers', { company_id: owner.companyId, business_name: 'C' });
    const invoice = await request(app)
      .post('/invoices')
      .set(bearer(owner))
      .send({ customerId, issuedOn: '2027-01-01', dueOn: '2027-01-01', items: [{ description: 'x', quantity: 1, unitPriceCents: 1 }] });
    expect(invoice.body.data.company).toEqual(details);

    expect((await patch({ phone: '', logo: null })).body.data).toMatchObject({ phone: null, logo: null, email: details.email });
  });

  it('stay within the company', async () => {
    expect((await get(other)).body.data).toMatchObject({ id: other.companyId, address: null, logo: null });
    expect((await patch({ id: owner.companyId, phone: 'x' }, other)).status).toBe(400);
  });

  it('are only for owners to change', async () => {
    for (const role of ['admin', 'employee', 'customer'] as const) {
      const person = await createUserAndLogin(owner.companyId, role);
      expect((await patch({ phone: 'x' }, person)).status).toBe(403);
      expect((await get(person)).status).toBe(403);
    }
  });

  it('refuse anything but a small PNG as the logo', async () => {
    const huge = Buffer.from(PNG, 'base64');
    huge.writeUInt32BE(50_000, 16);
    const bad = [
      'https://example.test/logo.png',
      `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"/>').toString('base64')}`,
      `data:image/png;base64,${Buffer.from('<script>alert(1)</script> padding padding').toString('base64')}`,
      `${LOGO}" onerror="alert(1)`,
      `data:image/png;base64,${huge.toString('base64')}`,
      `${LOGO.slice(0, -2)}${'A'.repeat(90_000)}`,
    ];
    for (const logo of bad) expect((await patch({ logo })).status, logo.slice(0, 60)).toBe(400);
    expect((await patch({})).status).toBe(400);
    expect((await patch({ email: 'nope' })).status).toBe(400);
    expect((await patch({ emailAdminsOnQuoteAnswer: 'yes' })).status).toBe(400);
  });
});
