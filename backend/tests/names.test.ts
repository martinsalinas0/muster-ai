import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { pool } from '../src/db/pool.ts';
import { app, bearer, createUserAndLogin, registerCompany, uniqueEmail, type Session } from './setup/helpers.ts';

let owner: Session;
beforeAll(async () => {
  owner = await registerCompany('names');
});

const send = (method: 'post' | 'patch', path: string, body: object) =>
  request(app)[method](path).set(bearer(owner)).send(body);

const add = (kind: string, body: object) => send('post', `/${kind}`, { email: uniqueEmail('n'), ...body });

describe.each([
  { kind: 'customers', role: 'customer', shown: 'Ramirez Digging' },
  { kind: 'contractors', role: 'contractor', shown: 'Luis Ramirez' },
] as const)('the names of $kind', ({ kind, role, shown }) => {
  it('are kept in parts, with an optional business name', async () => {
    const person = await add(kind, { firstName: 'Mary Ann', lastName: 'de la Cruz' });
    expect(person.body.data).toMatchObject({
      firstName: 'Mary Ann',
      lastName: 'de la Cruz',
      businessName: null,
      name: 'Mary Ann de la Cruz',
    });
    const parts = { firstName: 'Luis', lastName: 'Ramirez', businessName: 'Ramirez Digging' };
    expect((await add(kind, parts)).body.data).toMatchObject({ ...parts, name: shown });
  });

  it('say which part is missing', async () => {
    const res = await add(kind, { firstName: 'Only' });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([expect.objectContaining({ path: 'lastName' })]);
  });

  it('are found by business, by person, and by full name', async () => {
    const parts = { firstName: 'Zelda', lastName: `Quill${kind}`, businessName: 'Harbor Goods' };
    const { id } = (await add(kind, parts)).body.data;
    for (const search of [`zelda quill${kind}`, `quill${kind}`, `quill${kind} harbor`]) {
      const res = await request(app).get(`/${kind}`).query({ search }).set(bearer(owner));
      expect(res.body.data.items.map((p: { id: string }) => p.id), search).toEqual([id]);
    }
  });

  it('stay the same on the login', async () => {
    const user = await createUserAndLogin(owner.companyId, role);
    const parts = { firstName: 'Luis', lastName: 'Ramirez', businessName: 'Ramirez Digging' };
    await send('patch', `/${kind}/${user.profileId}`, parts);
    const me = (await request(app).get('/auth/me').set(bearer(user))).body.data;
    expect(me).toMatchObject({ user: { ...parts, name: shown }, profile: { ...parts, name: shown } });
  });
});

it('lets a customer become a business or a person, but not nameless', async () => {
  const path = `/customers/${(await add('customers', { businessName: 'Corner Shop' })).body.data.id}`;
  const refused = await send('patch', path, { businessName: '', phone: '555' });
  expect(refused.status).toBe(400);
  expect(refused.body.error.details).toHaveLength(2);
  const after = (await request(app).get(path).set(bearer(owner))).body.data;
  expect(after).toMatchObject({ name: 'Corner Shop', phone: null });

  const person = await send('patch', path, { businessName: null, firstName: 'Kim', lastName: 'Lee' });
  expect(person.body.data).toMatchObject({ businessName: null, name: 'Kim Lee' });
  const business = await send('patch', path, { businessName: 'Lee Shop', firstName: null, lastName: null });
  expect(business.body.data).toMatchObject({ firstName: null, lastName: null, name: 'Lee Shop' });
});

it('keeps a contractor a person', async () => {
  const path = `/contractors/${(await add('contractors', { firstName: 'Kim', lastName: 'Lee', businessName: 'Lee Co' })).body.data.id}`;
  for (const body of [{ firstName: '' }, { lastName: null }]) expect((await send('patch', path, body)).status).toBe(400);
  expect((await send('patch', path, { businessName: null })).body.data).toMatchObject({ businessName: null, name: 'Kim Lee' });
});

it('asks for the person when renaming a contractor stored with only a business name', async () => {
  const { rows } = await pool.query(
    `INSERT INTO contractors (company_id, business_name, email) VALUES ($1, 'Old Co', $2) RETURNING id, name`,
    [owner.companyId, uniqueEmail('old')],
  );
  expect(rows[0].name).toBe('Old Co');
  const path = `/contractors/${rows[0].id}`;
  expect((await send('patch', path, { phone: '555' })).status).toBe(200);
  for (const body of [{ businessName: null }, { firstName: 'Kim' }]) expect((await send('patch', path, body)).status).toBe(400);
  const named = await send('patch', path, { firstName: 'Kim', lastName: 'Lee' });
  expect(named.body.data).toMatchObject({ businessName: 'Old Co', name: 'Kim Lee' });
});

it('shows a contractor only the business name of a customer on their job', async () => {
  const contractor = await createUserAndLogin(owner.companyId, 'contractor');
  const customer = await send('post', '/customers', { firstName: 'Hidden', lastName: 'Contact', businessName: 'Big Store' });
  await send('post', '/jobs', { customerId: customer.body.data.id, contractorId: contractor.profileId, title: 'Job' });
  const res = await request(app).get('/jobs').set(bearer(contractor));
  expect(res.body.data.items[0].customerName).toBe('Big Store');
  expect(JSON.stringify(res.body)).not.toContain('Hidden');
});

it('keeps the shown name out of reach: the database works it out', async () => {
  await expect(pool.query("UPDATE customers SET name = 'x'")).rejects.toThrow(/can only be updated to DEFAULT/);
});
