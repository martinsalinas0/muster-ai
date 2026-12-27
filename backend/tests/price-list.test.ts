import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';

let owner: Session;
let admin: Session;
let other: Session;

beforeAll(async () => {
  owner = await registerCompany('prices');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  other = await registerCompany('prices-b');
});

const add = (s: Session, body: Record<string, unknown> = {}) =>
  request(app).post('/price-list').set(bearer(s)).send({ kind: 'part', name: 'Valve', unitPriceCents: 1250, ...body });
const change = (s: Session, id: string, body: Record<string, unknown>) =>
  request(app).patch(`/price-list/${id}`).set(bearer(s)).send(body);
const names = async (s: Session, query = '') =>
  (await request(app).get(`/price-list${query}`).set(bearer(s))).body.data.items.map((i: { name: string }) => i.name);

describe('the price list', () => {
  it('keeps services and parts, in order of name', async () => {
    const made = await add(owner, { name: ' Tune-up ', kind: 'service', unitPriceCents: 9900, taxable: false });
    expect(made.status).toBe(201);
    expect(made.body.data).toEqual({
      id: expect.any(String),
      kind: 'service',
      name: 'Tune-up',
      unitPriceCents: 9900,
      taxable: false,
      isActive: true,
    });
    expect((await add(admin, { name: 'filter 16x20' })).body.data).toMatchObject({ taxable: true });
    expect((await add(owner, { name: 'Capacitor' })).status).toBe(201);
    expect(await names(owner)).toEqual(['Capacitor', 'filter 16x20', 'Tune-up']);
    expect(await names(owner, '?kind=part')).toEqual(['Capacitor', 'filter 16x20']);
    expect(await names(owner, '?search=TUNE')).toEqual(['Tune-up']);
    expect(await names(owner, `?search=${encodeURIComponent('%')}`)).toEqual([]);
  });

  it('changes an entry, takes it off the list, and puts it back', async () => {
    const { id } = (await add(owner, { name: 'Thermostat' })).body.data;
    expect((await change(admin, id, { unitPriceCents: 15000 })).body.data).toMatchObject({ unitPriceCents: 15000 });
    expect((await change(owner, id, { isActive: false })).status).toBe(200);
    expect(await names(owner, '?isActive=true')).not.toContain('Thermostat');
    expect(await names(owner, '?isActive=false')).toEqual(['Thermostat']);
    expect((await change(owner, id, { isActive: true })).body.data.isActive).toBe(true);
    expect((await request(app).delete(`/price-list/${id}`).set(bearer(owner))).status).toBe(404);
  });

  it('lists a name once for each kind', async () => {
    const { id } = (await add(owner, { name: 'Smoke alarm' })).body.data;
    expect((await add(owner, { name: 'SMOKE ALARM' })).status).toBe(409);
    expect((await add(owner, { name: 'Smoke alarm', kind: 'service' })).status).toBe(201);
    const second = (await add(owner, { name: 'Smoke alarm 2' })).body.data.id;
    expect((await change(owner, second, { name: 'smoke alarm' })).status).toBe(409);
    expect((await change(owner, id, { name: 'Smoke Alarm' })).status).toBe(200);
  });

  it.each([
    ['no name', { name: ' ' }],
    ['an unknown kind', { kind: 'labor' }],
    ['a negative price', { unitPriceCents: -1 }],
    ['part of a cent', { unitPriceCents: 1.5 }],
    ['a company', { companyId: '00000000-0000-4000-8000-000000000000' }],
  ])('refuses %s', async (_label, body) => {
    expect((await add(owner, { name: 'Bad', ...body })).status).toBe(400);
  });

  it('refuses an empty change, and does not find what is not there', async () => {
    const { id } = (await add(owner, { name: 'Unchanged' })).body.data;
    expect((await change(owner, id, {})).status).toBe(400);
    expect((await change(owner, '00000000-0000-4000-8000-000000000000', { name: 'x' })).status).toBe(404);
  });
});

describe('who reaches the price list', () => {
  it('is only owners and admins', async () => {
    const { id } = (await add(owner, { name: 'Private price' })).body.data;
    for (const role of ['employee', 'contractor', 'customer'] as const) {
      const s = await createUserAndLogin(owner.companyId, role);
      expect((await request(app).get('/price-list').set(bearer(s))).status, role).toBe(403);
      expect((await add(s, { name: role })).status, role).toBe(403);
      expect((await change(s, id, { unitPriceCents: 1 })).status, role).toBe(403);
    }
    expect((await request(app).get('/price-list')).status).toBe(401);
  });

  it("never reaches another company's", async () => {
    const { id } = (await add(owner, { name: 'Ours' })).body.data;
    expect(await names(other)).toEqual([]);
    expect((await change(other, id, { unitPriceCents: 1 })).status).toBe(404);
    // The same name in two companies does not clash.
    expect((await add(other, { name: 'Ours' })).status).toBe(201);
  });
});
