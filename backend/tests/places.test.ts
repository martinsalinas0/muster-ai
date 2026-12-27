import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow } from './setup/sql.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let admin: Member;
let employee: Member;
let contractor: Member;
let customer: Member;
let neighbor: Member;
let other: Session;
let theirs: Member;

const MISSING = '00000000-0000-4000-8000-000000000000';
const HOME = { addressLine1: '1 Home St', city: 'Portland', state: 'OR', postalCode: '97201' };
const HOME_TEXT = '1 Home St, Portland, OR 97201';
const SECRET = { contactName: 'Terry Tenant', contactPhone: '503-555-0911', entryNote: 'Code 4417' };

const call = (s: Session, method: 'get' | 'post' | 'patch' | 'delete' | 'put', path: string, body?: object) => {
  const req = request(app)[method](path).set(bearer(s));
  return body ? req.send(body) : req;
};
const good = async (req: request.Test) => {
  const res = await req;
  expect(res.status, res.text).toBeLessThan(300);
  return res.body.data;
};
const placesOf = (c: Member) => `/customers/${c.profileId}/places`;
const addPlace = (body: object = {}, c = customer, s = owner) => good(call(s, 'post', placesOf(c), { addressLine1: '22 Oak St', ...body }));
const mainOf = async (c: Member, s = owner) =>
  (await good(call(s, 'get', placesOf(c)))).items.find((p: { isMain: boolean }) => p.isMain);
const makeJob = (body: object = {}) => good(call(owner, 'post', '/jobs', { customerId: customer.profileId, title: 'Work', ...body }));
const showAddresses = (on: boolean) => good(call(owner, 'patch', '/customer-access/employee', { address: on }));
const quoteBody = { title: 'Fence', issuedOn: '2027-01-01', expiresOn: '2099-01-01', items: [{ description: 'Labor', quantity: 1, unitPriceCents: 1000 }] };

beforeAll(async () => {
  owner = await registerCompany('places-a');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  neighbor = await createUserAndLogin(owner.companyId, 'customer');
  other = await registerCompany('places-b');
  theirs = await createUserAndLogin(other.companyId, 'customer');
  await good(call(owner, 'patch', `/customers/${customer.profileId}`, HOME));
});

describe("a customer's places", () => {
  it('begin with their own address, however they were added', async () => {
    const added = await good(call(owner, 'post', '/customers', { firstName: 'New', lastName: 'Person', ...HOME }));
    const { items, pagination } = await good(call(owner, 'get', `/customers/${added.id}/places`));
    expect(pagination.total).toBe(1);
    expect(items[0]).toMatchObject({ isMain: true, label: 'Main address', address: HOME_TEXT, isActive: true, ...HOME });
  });

  it('can be added and changed by owners and admins, and seen by them', async () => {
    const place = await addPlace({ name: 'Duplex', city: 'Salem', ...SECRET }, customer, admin);
    expect(place).toMatchObject({ isMain: false, label: 'Duplex', address: '22 Oak St, Salem', ...SECRET });
    const path = `${placesOf(customer)}/${place.id}`;
    expect(await good(call(owner, 'patch', path, { name: null }))).toMatchObject({ label: '22 Oak St' });
    expect(await good(call(owner, 'get', path))).toMatchObject({ id: place.id, contactName: 'Terry Tenant' });
    expect((await call(owner, 'post', placesOf(customer), { name: 'No address' })).status).toBe(400);
    expect((await call(owner, 'patch', path, { addressLine1: '' })).status).toBe(400);
    expect((await call(owner, 'patch', path, {})).status).toBe(400);
    expect((await call(owner, 'post', placesOf(customer), { addressLine1: 'x', company_id: other.companyId })).status).toBe(400);
  });

  it('keep the main address on the customer, and always on the list', async () => {
    const main = await mainOf(customer);
    const path = `${placesOf(customer)}/${main.id}`;
    expect((await call(owner, 'patch', path, { addressLine1: 'Elsewhere' })).status).toBe(409);
    expect((await call(owner, 'patch', path, { isActive: false })).status).toBe(409);
    expect(await good(call(owner, 'patch', path, { entryNote: 'Side door' }))).toMatchObject({ entryNote: 'Side door', address: HOME_TEXT });
    await good(call(owner, 'patch', path, { entryNote: null }));
  });

  it('are for staff who may see addresses, and otherwise look empty', async () => {
    const place = await addPlace();
    const path = `${placesOf(customer)}/${place.id}`;
    await showAddresses(false);
    expect((await good(call(employee, 'get', placesOf(customer)))).items).toEqual([]);
    expect((await call(employee, 'get', path)).status).toBe(404);
    expect((await call(employee, 'post', '/jobs', { customerId: customer.profileId, title: 'x', placeId: place.id })).status).toBe(403);
    await showAddresses(true);
    expect((await good(call(employee, 'get', path))).id).toBe(place.id);
    expect(await good(call(employee, 'post', '/jobs', { customerId: customer.profileId, title: 'x', placeId: place.id }))).toMatchObject({ serviceAddress: '22 Oak St' });
    await showAddresses(false);
    for (const who of [employee, contractor, customer]) {
      expect((await call(who, 'post', placesOf(customer), { addressLine1: 'x' })).status).toBe(403);
      expect((await call(who, 'patch', path, { name: 'x' })).status).toBe(403);
    }
    for (const who of [contractor, customer]) expect((await call(who, 'get', placesOf(customer))).status).toBe(403);
    expect((await request(app).get(placesOf(customer))).status).toBe(401);
  });

  it('are shown to the customer without what the company noted', async () => {
    const place = await addPlace({ name: 'Seen', ...SECRET });
    const gone = await addPlace({ name: 'Gone' });
    await good(call(owner, 'patch', `${placesOf(customer)}/${gone.id}`, { isActive: false }));
    const res = await call(customer, 'get', '/my/places?pageSize=100');
    const items = res.body.data.items as { id: string }[];
    expect(items.find(({ id }) => id === place.id)).toEqual({ id: place.id, isMain: false, label: 'Seen', name: 'Seen', address: '22 Oak St' });
    expect(items.map(({ id }) => id)).not.toContain(gone.id);
    expect(res.text).not.toMatch(/Terry|0911|4417/);
    expect((await good(call(neighbor, 'get', '/my/places'))).items).toHaveLength(1);
    expect((await call(contractor, 'get', '/my/places')).status).toBe(403);
    expect((await good(call(owner, 'get', '/my/places'))).items).toEqual([]);
  });

  it("are closed to other companies and other customers' pages", async () => {
    const place = await addPlace();
    const foreign = await mainOf(theirs, other);
    for (const [who, path] of [
      [other, `${placesOf(customer)}/${place.id}`],
      [owner, `${placesOf(neighbor)}/${place.id}`],
      [owner, `${placesOf(theirs)}/${foreign.id}`],
      [owner, `${placesOf(customer)}/${foreign.id}`],
    ] as const) {
      expect((await call(who, 'get', path)).status).toBe(404);
      expect((await call(who, 'patch', path, { name: 'x' })).status).toBe(404);
    }
    expect((await call(other, 'get', placesOf(customer))).status).toBe(404);
    expect((await call(other, 'post', placesOf(customer), { addressLine1: 'x' })).status).toBe(404);
  });

  it('go away with the customer', async () => {
    const gone = await good(call(owner, 'post', '/customers', { firstName: 'Going', lastName: 'Away' }));
    const place = await good(call(owner, 'post', `/customers/${gone.id}/places`, { addressLine1: 'x' }));
    await good(call(owner, 'post', '/equipment', { customerId: gone.id, name: 'Pump', placeId: place.id }));
    await good(call(owner, 'delete', `/customers/${gone.id}`));
    expect((await pool.query('SELECT 1 FROM customer_places WHERE customer_id = $1', [gone.id])).rowCount).toBe(0);
  });

  it('are found by search only by those who may see addresses', async () => {
    await addPlace({ addressLine1: '777 Findable Way', city: 'Bend' });
    const find = async (who: Session, text: string) =>
      (await good(call(who, 'get', `/customers?search=${encodeURIComponent(text)}`))).items.map((c: { id: string }) => c.id);
    expect(await find(owner, '777 findable way, bend')).toEqual([customer.profileId]);
    expect(await find(owner, '1 Home St')).toContain(customer.profileId);
    for (const text of ['777 Findable', '1 Home St']) expect(await find(employee, text)).toEqual([]);
    expect(await find(other, '777 Findable')).toEqual([]);
  });
});

describe('a job at a place', () => {
  it('copies the address, and shows each person what they may know', async () => {
    const place = await addPlace({ name: 'Rental', ...SECRET });
    const job = await makeJob({ placeId: place.id, contractorId: contractor.profileId });
    expect(job).toMatchObject({ placeId: place.id, serviceAddress: '22 Oak St', place: { label: 'Rental', isMain: false, ...SECRET } });
    expect((await good(call(employee, 'get', `/jobs/${job.id}`))).place).toMatchObject(SECRET);
    const seen = await good(call(contractor, 'get', `/jobs/${job.id}`));
    expect(seen.place).toEqual(SECRET);
    expect(seen).not.toHaveProperty('placeId');
    const theirView = await call(customer, 'get', `/jobs/${job.id}`);
    expect(theirView.body.data.place).toEqual({ label: 'Rental' });
    expect(theirView.text).not.toMatch(/Terry|0911|4417/);
    const listed = (await good(call(owner, 'get', `/jobs?placeId=${place.id}`))).items;
    expect(listed.map((j: { id: string }) => j.id)).toEqual([job.id]);
    expect((await makeJob({ placeId: place.id, serviceAddress: 'Behind the barn' })).serviceAddress).toBe('Behind the barn');
    expect(await makeJob()).toMatchObject({ placeId: null, place: null, serviceAddress: null });
  });

  it('refuses a place of anybody else like a missing one', async () => {
    const job = await makeJob();
    const quote = await good(call(owner, 'post', '/quotes', { customerId: customer.profileId, ...quoteBody }));
    const equipment = await good(call(owner, 'post', '/equipment', { customerId: customer.profileId, name: 'Pump' }));
    for (const id of [(await mainOf(neighbor)).id, (await mainOf(theirs, other)).id, MISSING]) {
      const tries = [
        call(owner, 'post', '/jobs', { customerId: customer.profileId, title: 'x', placeId: id }),
        call(owner, 'patch', `/jobs/${job.id}`, { placeId: id }),
        call(owner, 'post', '/quotes', { customerId: customer.profileId, ...quoteBody, placeId: id }),
        call(owner, 'patch', `/quotes/${quote.id}`, { placeId: id }),
        call(owner, 'post', '/equipment', { customerId: customer.profileId, name: 'x', placeId: id }),
        call(owner, 'patch', `/equipment/${equipment.id}`, { placeId: id }),
        call(customer, 'post', '/work-requests', { description: 'x', placeId: id }),
      ];
      for (const res of await Promise.all(tries)) {
        expect(res.status, res.text).toBe(422);
        expect(res.body.error.details).toEqual((await call(owner, 'patch', `/jobs/${job.id}`, { placeId: MISSING })).body.error.details);
      }
    }
    await expect(
      pool.query('UPDATE jobs SET place_id = $2 WHERE id = $1', [job.id, (await mainOf(neighbor)).id]),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('can move, which the history tells, and leaves the place behind with its customer', async () => {
    const place = await addPlace({ name: 'Cabin', addressLine1: '9 Lake Rd' });
    const job = await makeJob({ serviceAddress: 'Somewhere' });
    const path = `/jobs/${job.id}`;
    expect(await good(call(owner, 'patch', path, { placeId: place.id }))).toMatchObject({ serviceAddress: '9 Lake Rd' });
    const { items } = await good(call(owner, 'get', `${path}/history`));
    expect(items[0].changes).toEqual([
      { field: 'place', from: null, to: 'Cabin' },
      { field: 'serviceAddress', from: 'Somewhere', to: '9 Lake Rd' },
    ]);
    expect((await call(owner, 'patch', path, { customerId: neighbor.profileId, placeId: place.id })).status).toBe(422);
    expect(await good(call(owner, 'patch', path, { customerId: neighbor.profileId }))).toMatchObject({ placeId: null, place: null });
  });

  it('keeps a place that was taken off the list, but no other job can get it', async () => {
    const place = await addPlace({ name: 'Sold' });
    const job = await makeJob({ placeId: place.id });
    await good(call(owner, 'patch', `${placesOf(customer)}/${place.id}`, { isActive: false }));
    expect(await good(call(owner, 'patch', `/jobs/${job.id}`, { title: 'Still here', placeId: place.id }))).toMatchObject({ placeId: place.id });
    expect((await call(owner, 'post', '/jobs', { customerId: customer.profileId, title: 'x', placeId: place.id })).status).toBe(409);
    expect((await call(customer, 'post', '/work-requests', { description: 'x', placeId: place.id })).status).toBe(422);
    await good(call(owner, 'patch', `${placesOf(customer)}/${place.id}`, { isActive: true }));
    expect((await makeJob({ placeId: place.id })).placeId).toBe(place.id);
  });

  it('repeats at the same place', async () => {
    const place = await addPlace({ name: 'Weekly' });
    const job = await makeJob({ placeId: place.id, scheduledStart: '2027-01-01T10:00:00Z', repeat: { every: 1, unit: 'week', timeZone: 'UTC' } });
    const { nextJobId } = await good(call(owner, 'patch', `/jobs/${job.id}`, { status: 'completed' }));
    expect(await good(call(owner, 'get', `/jobs/${nextJobId}`))).toMatchObject({ placeId: place.id, serviceAddress: '22 Oak St' });
  });
});

describe('correcting an address', () => {
  it('moves the unfinished jobs that had it, and no others', async () => {
    const place = await addPlace({ addressLine1: '5 Elm Stret' });
    const open = await makeJob({ placeId: place.id });
    const typed = await makeJob({ placeId: place.id, serviceAddress: '5 Elm, back gate' });
    const done = await makeJob({ placeId: place.id, status: 'completed' });
    await good(call(owner, 'patch', `${placesOf(customer)}/${place.id}`, { addressLine1: '5 Elm Street' }));
    const address = async (job: { id: string }) => (await good(call(owner, 'get', `/jobs/${job.id}`))).serviceAddress;
    expect(await Promise.all([open, typed, done].map(address))).toEqual(['5 Elm Street', '5 Elm, back gate', '5 Elm Stret']);
    const history = async (job: { id: string }) => (await good(call(owner, 'get', `/jobs/${job.id}/history`))).items;
    expect((await history(open))[0]).toMatchObject({ action: 'changed', changes: [{ field: 'serviceAddress', from: '5 Elm Stret', to: '5 Elm Street' }] });
    expect(await history(typed)).toHaveLength(1);
  });

  it('works for the main address, on the customer', async () => {
    const mover = await good(call(owner, 'post', '/customers', { firstName: 'Mo', lastName: 'Ver', ...HOME }));
    const main = (await good(call(owner, 'get', `/customers/${mover.id}/places`))).items[0];
    const job = await makeJob({ customerId: mover.id, placeId: main.id });
    const bystander = await makeJob({ customerId: mover.id, serviceAddress: HOME_TEXT });
    expect(job.serviceAddress).toBe(HOME_TEXT);
    await good(call(owner, 'patch', `/customers/${mover.id}`, { addressLine1: '2 Home St' }));
    expect((await good(call(owner, 'get', `/jobs/${job.id}`))).serviceAddress).toBe('2 Home St, Portland, OR 97201');
    expect((await good(call(owner, 'get', `/jobs/${bystander.id}`))).serviceAddress).toBe(HOME_TEXT);
    // Clearing it leaves nobody without a door to go to.
    await good(call(owner, 'patch', `/customers/${mover.id}`, { addressLine1: null, city: null, state: null, postalCode: null }));
    expect((await good(call(owner, 'get', `/jobs/${job.id}`))).serviceAddress).toBe('2 Home St, Portland, OR 97201');
  });
});

describe('quotes and invoices', () => {
  const accept = async (body: object) => {
    const quote = await good(call(owner, 'post', '/quotes', { customerId: customer.profileId, ...quoteBody, ...body }));
    await good(call(owner, 'post', `/quotes/${quote.id}/send`));
    const { jobId } = await good(call(owner, 'post', `/quotes/${quote.id}/accept`, { revision: quote.revision }));
    return { quote, job: await good(call(owner, 'get', `/jobs/${jobId}`)) };
  };

  it('show where the work is, and make the job there', async () => {
    const place = await addPlace({ name: 'Garage', ...SECRET });
    const { quote, job } = await accept({ placeId: place.id });
    expect(quote).toMatchObject({ placeId: place.id, placeLabel: 'Garage', workAddress: '22 Oak St', customerAddress: HOME_TEXT });
    expect(job).toMatchObject({ placeId: place.id, serviceAddress: '22 Oak St' });
    const seen = await call(customer, 'get', `/quotes/${quote.id}`);
    expect(seen.body.data.workAddress).toBe('22 Oak St');
    expect(seen.text).not.toMatch(/Terry|0911|4417/);
    const dates = { issuedOn: '2027-01-01', dueOn: '2027-02-01', items: quoteBody.items };
    const invoice = await good(call(owner, 'post', '/invoices', { customerId: customer.profileId, jobId: job.id, ...dates }));
    expect(invoice.workAddress).toBe('22 Oak St');
    expect((await good(call(owner, 'post', '/invoices', { customerId: customer.profileId, ...dates }))).workAddress).toBeNull();
  });

  it('use the main address without a place', async () => {
    const { quote, job } = await accept({});
    expect(quote).toMatchObject({ placeId: null, workAddress: null });
    expect(job).toMatchObject({ placeId: (await mainOf(customer)).id, serviceAddress: HOME_TEXT });
  });

  it('lose the place when the customer changes', async () => {
    const place = await addPlace();
    const quote = await good(call(owner, 'post', '/quotes', { customerId: customer.profileId, ...quoteBody, placeId: place.id }));
    expect(await good(call(owner, 'patch', `/quotes/${quote.id}`, { customerId: neighbor.profileId }))).toMatchObject({ placeId: null });
  });
});

describe('equipment and requests', () => {
  it('put equipment at a place, or the main one', async () => {
    const place = await addPlace({ name: 'Shed' });
    const add = (body: object, who: Session = owner) => good(call(who, 'post', '/equipment', { name: 'Pump', ...body }));
    const atMain = await add({ customerId: customer.profileId });
    expect(atMain).toMatchObject({ placeId: (await mainOf(customer)).id, placeLabel: 'Main address' });
    expect(await good(call(owner, 'patch', `/equipment/${atMain.id}`, { placeId: place.id }))).toMatchObject({ placeLabel: 'Shed' });
    const job = await makeJob({ placeId: place.id, contractorId: contractor.profileId });
    const byContractor = await add({ jobId: job.id }, contractor);
    expect(byContractor).not.toHaveProperty('placeLabel');
    const { items } = await good(call(owner, 'get', `/equipment?placeId=${place.id}`));
    expect(items.map((e: { id: string }) => e.id).sort()).toEqual([atMain.id, byContractor.id].sort());
    expect((await good(call(customer, 'get', `/equipment/${atMain.id}`))).placeLabel).toBe('Shed');
    expect(await good(call(employee, 'get', `/equipment/${atMain.id}`))).toMatchObject({ placeId: null, placeLabel: null });
    expect((await call(contractor, 'patch', `/equipment/${byContractor.id}`, { placeId: place.id })).status).toBe(400);
  });

  it('let a customer say which place needs work', async () => {
    const place = await addPlace({ name: 'Studio', city: 'Salem', ...SECRET });
    const sent = await good(call(customer, 'post', '/work-requests', { description: 'Fix it', placeId: place.id }));
    expect(sent).toMatchObject({ placeLabel: 'Studio' });
    expect(await good(call(owner, 'get', `/work-requests/${sent.id}`))).toMatchObject({ placeId: place.id, placeLabel: 'Studio', addressLine1: '22 Oak St', city: 'Salem' });
    const plain = await good(call(customer, 'post', '/work-requests', { description: 'Fix it' }));
    expect(await good(call(owner, 'get', `/work-requests/${plain.id}`))).toMatchObject({ placeId: null, addressLine1: '1 Home St' });
  });
});

it('the migration links only jobs at the customer own address, and all equipment', async () => {
  const id = customer.profileId!;
  const row = { company_id: owner.companyId, customer_id: id, title: 'Old' };
  const same = await insertRow('jobs', { ...row, service_address: ` ${HOME_TEXT.toUpperCase()} ` });
  const typed = await insertRow('jobs', { ...row, service_address: 'The barn' });
  const none = await insertRow('jobs', row);
  const equipment = await insertRow('equipment', { company_id: owner.companyId, customer_id: id, name: 'Old', updated_by_name: 'x' });
  const sql = await readFile(new URL('../migrations/0029_customer_places.sql', import.meta.url), 'utf8');
  await pool.query(sql.slice(sql.indexOf('UPDATE jobs j')));
  const main = (await mainOf(customer)).id;
  const places = async (table: string, ids: string[]) =>
    Promise.all(ids.map(async (each) => (await pool.query(`SELECT place_id FROM ${table} WHERE id = $1`, [each])).rows[0].place_id));
  expect(await places('jobs', [same, typed, none])).toEqual([main, null, null]);
  expect(await places('equipment', [equipment])).toEqual([main]);
});
