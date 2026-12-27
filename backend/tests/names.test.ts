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

describe.each(['customers', 'contractors'])('the names of %s', (kind) => {
  const add = (body: object) => send('post', `/${kind}`, { email: uniqueEmail('n'), ...body });

  it('are kept in parts, and a business name is the one shown', async () => {
    const person = await add({ firstName: 'Mary Ann', lastName: 'de la Cruz' });
    expect(person.body.data).toMatchObject({
      firstName: 'Mary Ann',
      lastName: 'de la Cruz',
      businessName: null,
      name: 'Mary Ann de la Cruz',
    });
    const both = await add({ firstName: 'Luis', lastName: 'Ramirez', businessName: 'Ramirez Digging' });
    expect(both.body.data).toMatchObject({ firstName: 'Luis', lastName: 'Ramirez', name: 'Ramirez Digging' });
  });

  it('say which part is missing', async () => {
    const res = await add({ firstName: 'Only' });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ path: 'lastName', message: 'Required without a business name' }]);
  });

  it('cannot be edited down to nothing, but may become a business or a person', async () => {
    const { id } = (await add({ businessName: 'Corner Shop' })).body.data;
    const path = `/${kind}/${id}`;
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

  it('are found by business, by contact person, and by full name', async () => {
    const { id } = (await add({ firstName: 'Zelda', lastName: `Quill${kind}`, businessName: 'Harbor Goods' })).body.data;
    for (const search of [`zelda quill${kind}`, `quill${kind}`, `quill${kind} harbor`]) {
      const res = await request(app).get(`/${kind}`).query({ search }).set(bearer(owner));
      expect(res.body.data.items.map((p: { id: string }) => p.id), search).toEqual([id]);
    }
  });

  it('stay the same on the login', async () => {
    const role = kind === 'customers' ? 'customer' : 'contractor';
    const user = await createUserAndLogin(owner.companyId, role);
    const read = async () => (await request(app).get('/auth/me').set(bearer(user))).body.data;
    await send('patch', `/${kind}/${user.profileId}`, { businessName: 'Now a Business' });
    const names = { firstName: 'Test', lastName: role, businessName: 'Now a Business', name: 'Now a Business' };
    expect(await read()).toMatchObject({ user: names, profile: names });
  });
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
