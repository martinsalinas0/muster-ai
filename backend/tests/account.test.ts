import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../src/auth/roles.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';

let ownerA: Session;
let ownerB: Session;

beforeAll(async () => {
  ownerA = await registerCompany('account-a');
  ownerB = await registerCompany('account-b');
});

const patch = (path: string, body: object, s?: Session) =>
  request(app)
    .patch(path)
    .set(s ? bearer(s) : {})
    .send(body);
const me = async (s: Session) => (await request(app).get('/auth/me').set(bearer(s))).body.data;

describe.each([
  {
    path: '/auth/me',
    read: async (s: Session) => (await me(s)).user,
    good: { firstName: ' New ', lastName: ' Name ' },
    after: { firstName: 'New', lastName: 'Name', name: 'New Name' },
    bad: [{ firstName: 'x' }, { firstName: ' ', lastName: 'x' }, { firstName: 'x', lastName: null }, { name: 'New Name' }],
  },
  {
    path: '/auth/company',
    read: async (s: Session) => (await me(s)).company,
    good: { name: '  New Name  ' },
    after: { name: 'New Name' },
    bad: [{ name: '   ' }, { name: null }, { name: 'x'.repeat(201) }],
  },
])('PATCH $path', ({ path, read, good, after, bad }) => {
  it("changes the owner's own, trimmed, and nobody else's", async () => {
    const [before, other] = [await read(ownerA), await me(ownerB)];
    const res = await patch(path, good, ownerA);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ ...before, ...after });
    expect(await read(ownerA)).toEqual({ ...before, ...after });
    expect(await me(ownerB)).toEqual(other);
  });

  it('refuses everyone but the owner', async () => {
    const before = await read(ownerA);
    for (const role of ['employee', 'contractor', 'customer'] satisfies Role[]) {
      const member = await createUserAndLogin(ownerA.companyId, role);
      const own = await read(member);
      expect((await patch(path, good, member)).status, role).toBe(403);
      expect(await read(member)).toEqual(own);
    }
    expect((await patch(path, good)).status).toBe(401);
    expect(await read(ownerA)).toEqual(before);
  });

  it('refuses bad names and any attempt to name another record', async () => {
    const [before, other] = [await read(ownerA), await me(ownerB)];
    for (const body of [
      {},
      ...bad,
      { ...good, id: ownerB.userId },
      { ...good, companyId: ownerB.companyId },
      { ...good, company_id: ownerB.companyId },
      { ...good, role: 'owner' },
    ]) {
      const res = await patch(path, body, ownerA);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(await read(ownerA)).toEqual(before);
    expect(await me(ownerB)).toEqual(other);
  });
});
