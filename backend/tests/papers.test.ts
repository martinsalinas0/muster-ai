import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { settleBackground } from '../src/lib/background.ts';
import { testPhotos } from '../src/lib/photo-storage.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow, pgErrorCode } from './setup/sql.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let admin: Member;
let employee: Member;
let contractor: Member;
let colleague: Member;
let customer: Member;
let other: Session;
let foreign: { contractor: string; paper: string };

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PDF = Buffer.from('%PDF-1.7 made up');
const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, who: Session, body?: object) =>
  request(app)[method](path).set(bearer(who)).send(body);
const put = (path: string, who: Session, body: Buffer, type = 'application/pdf') =>
  request(app).put(path).set(bearer(who)).set('Content-Type', type).send(body);
const of = (who: { profileId: string | null } = contractor) => `/contractors/${who.profileId}/papers`;
const policy = { kind: 'insurance', number: 'P-1', issuer: 'Acme Mutual', expiresOn: '2030-05-01' };
const add = async (body: object = policy, whose = contractor) => {
  const res = await call('post', of(whose), owner, body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data.id as string;
};
/** The files kept for this company. */
const stored = async () => {
  await settleBackground();
  return [...testPhotos.keys()].filter((key) => key.startsWith(`${owner.companyId}/papers/`));
};

beforeAll(async () => {
  [owner, other] = [await registerCompany('papers'), await registerCompany('otherpapers')];
  admin = await createUserAndLogin(owner.companyId, 'admin');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  colleague = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  const theirs = await insertRow('contractors', {
    company_id: other.companyId, first_name: 'Not', last_name: 'Yours', email: 'not@yours.test',
  });
  const paper = (await call('post', `/contractors/${theirs}/papers`, other, policy)).body.data.id;
  await put(`/contractors/${theirs}/papers/${paper}/file`, other, PDF);
  foreign = { contractor: theirs, paper };
});

describe('keeping papers', () => {
  it('is for owners and admins', async () => {
    const made = await call('post', of(), admin, policy);
    expect(made.status).toBe(201);
    const { id } = made.body.data;
    expect(made.body.data).toEqual({
      id, ...policy, receivedOn: null, fileType: null, updatedByName: 'Test admin', updatedAt: expect.any(String),
    });
    const changed = await call('patch', `${of()}/${id}`, owner, { expiresOn: '2031-05-01', number: '' });
    expect(changed.body.data).toMatchObject({ expiresOn: '2031-05-01', number: null, issuer: 'Acme Mutual', updatedByName: 'papers Owner' });
    expect((await call('get', of(), admin)).body.data.items).toContainEqual(changed.body.data);
    for (const who of [employee, contractor, customer]) {
      expect((await call('get', of(), who)).status).toBe(403);
      expect((await call('post', of(), who, policy)).status).toBe(403);
      expect((await call('patch', `${of()}/${id}`, who, { number: 'x' })).status).toBe(403);
      expect((await call('delete', `${of()}/${id}`, who)).status).toBe(403);
      expect((await call('get', `${of()}/${id}/file`, who)).status).toBe(403);
      expect((await put(`${of()}/${id}/file`, who, PDF)).status).toBe(403);
      expect((await call('delete', `${of()}/${id}/file`, who)).status).toBe(403);
    }
    expect((await call('delete', `${of()}/${id}`, admin)).status).toBe(200);
    expect((await call('patch', `${of()}/${id}`, owner, { number: 'x' })).status).toBe(404);
  });

  it('refuses bad input', async () => {
    for (const body of [
      {}, { kind: 'passport' }, { ...policy, expiresOn: '2025-02-29' }, { ...policy, number: '123-45-6789' },
      { ...policy, receivedOn: '2026-01-01' }, { ...policy, companyId: other.companyId },
    ]) expect((await call('post', of(), owner, body)).status, JSON.stringify(body)).toBe(400);
    expect((await call('patch', `${of()}/${await add()}`, owner, {})).status).toBe(400);
  });

  it('never reaches another company', async () => {
    const mine = await add();
    const theirs = `/contractors/${foreign.contractor}/papers`;
    expect((await call('get', theirs, owner)).status).toBe(404);
    expect((await call('post', theirs, owner, policy)).status).toBe(404);
    for (const path of [`${theirs}/${foreign.paper}`, `${of()}/${foreign.paper}`, `${of(colleague)}/${mine}`]) {
      expect((await call('patch', path, owner, { number: 'x' })).status).toBe(404);
      expect((await call('delete', path, owner)).status).toBe(404);
      expect((await call('get', `${path}/file`, owner)).status).toBe(404);
      expect((await put(`${path}/file`, owner, PDF)).status).toBe(404);
      expect((await call('delete', `${path}/file`, owner)).status).toBe(404);
    }
    const crossed = { company_id: owner.companyId, contractor_id: foreign.contractor, kind: 'license', updated_by_name: 'x' };
    expect(await pgErrorCode(insertRow('contractor_papers', crossed))).toBe('23503');
  });
});

describe('a W-9', () => {
  it('is only the day it was received', async () => {
    const id = await add({ kind: 'w9', receivedOn: '2026-01-15' }, colleague);
    const path = `${of(colleague)}/${id}`;
    expect((await call('post', of(colleague), owner, { kind: 'w9', receivedOn: '2026-02-01' })).status).toBe(409);
    expect((await call('post', of(), owner, { kind: 'w9' })).status).toBe(400);
    for (const field of ['number', 'issuer', 'expiresOn']) {
      const value = field === 'expiresOn' ? '2030-01-01' : '1';
      expect((await call('post', of(), owner, { kind: 'w9', receivedOn: '2026-01-15', [field]: value })).status).toBe(400);
      expect((await call('patch', path, owner, { [field]: value })).status).toBe(400);
    }
    const before = await stored();
    expect((await put(`${path}/file`, owner, PDF)).status).toBe(409);
    expect(await stored()).toEqual(before);
    expect((await call('patch', path, owner, { receivedOn: '2026-01-16' })).body.data.receivedOn).toBe('2026-01-16');
    const forced = { company_id: owner.companyId, contractor_id: contractor.profileId, kind: 'w9', received_on: '2026-01-01', number: '1', updated_by_name: 'x' };
    expect(await pgErrorCode(insertRow('contractor_papers', forced))).toBe('23514');
  });
});

describe('copies', () => {
  it('are stored privately, replaced, and removed without a trace', async () => {
    const before = (await stored()).length;
    const path = `${of()}/${await add()}`;
    expect((await call('get', `${path}/file`, owner)).status).toBe(404);
    const sent = await put(`${path}/file`, admin, PDF);
    expect(sent.body.data).toMatchObject({ fileType: 'pdf', updatedByName: 'Test admin' });
    expect(sent.body.data).not.toHaveProperty('fileId');
    const file = await call('get', `${path}/file`, owner);
    expect(file.body).toEqual(PDF);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['content-disposition']).toBe('attachment; filename="paper.pdf"');
    expect(file.headers['cache-control']).toBe('private, no-store');
    const [first] = (await stored()).slice(-1);

    expect((await put(`${path}/file`, owner, JPEG, 'image/jpeg')).body.data.fileType).toBe('jpeg');
    expect((await call('get', `${path}/file`, owner)).headers['content-type']).toBe('image/jpeg');
    expect(await stored()).toHaveLength(before + 1);
    expect(await stored()).not.toContain(first);

    // Other changes keep the copy.
    await call('patch', path, owner, { number: 'P-2' });
    expect(await stored()).toHaveLength(before + 1);
    expect((await call('delete', `${path}/file`, owner)).body.data.fileType).toBeNull();
    expect(await stored()).toHaveLength(before);

    await put(`${path}/file`, owner, PDF);
    expect((await call('delete', path, owner)).status).toBe(200);
    expect(await stored()).toHaveLength(before);
  });

  it('are judged by their content, and at most 10 MB', async () => {
    const path = `${of()}/${await add()}/file`;
    const before = await stored();
    expect((await put(path, owner, Buffer.from('<html>hello</html>'))).status).toBe(400);
    expect((await put(path, owner, PDF, 'text/html')).status).toBe(400);
    expect((await put(path, owner, Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]))).status).toBe(413);
    expect(await stored()).toEqual(before);
  });

  it('go when the contractor is deleted', async () => {
    const before = await stored();
    const gone = await createUserAndLogin(owner.companyId, 'contractor');
    await put(`${of(gone)}/${await add(policy, gone)}/file`, owner, PDF);
    expect(await stored()).toHaveLength(before.length + 1);
    expect((await call('delete', `/contractors/${gone.profileId}`, owner)).status).toBe(200);
    expect(await stored()).toEqual(before);
    expect((await call('delete', `/contractors/${gone.profileId}`, owner)).status).toBe(404);
  });
});

describe('who else learns of them', () => {
  it('shows contractors only their own, without who keeps them', async () => {
    const mine = await add({ ...policy, number: 'MINE' });
    const theirs = await add({ ...policy, number: 'THEIRS' }, colleague);
    await put(`${of()}/${mine}/file`, owner, PDF);
    await put(`${of(colleague)}/${theirs}/file`, owner, PDF);
    const res = await call('get', '/my/papers?pageSize=100', contractor);
    const { items, pagination } = res.body.data;
    expect(pagination.total).toBe(items.length);
    expect(items).toContainEqual({ id: mine, ...policy, number: 'MINE', receivedOn: null, fileType: 'pdf' });
    expect(JSON.stringify(res.body)).not.toMatch(/THEIRS|updatedBy|fileId/);
    expect((await call('get', `/my/papers/${mine}/file`, contractor)).body).toEqual(PDF);
    for (const id of [theirs, foreign.paper]) {
      expect((await call('get', `/my/papers/${id}/file`, contractor)).status).toBe(404);
    }
    for (const who of [owner, employee, customer]) expect((await call('get', '/my/papers', who)).status).toBe(403);
    const self = (await call('get', `/contractors/${contractor.profileId}`, contractor)).body.data;
    expect(self).not.toHaveProperty('expiries');
  });

  it('tells employees only what runs out, and when', async () => {
    const who = await createUserAndLogin(owner.companyId, 'contractor');
    await add({ ...policy, expiresOn: '2031-01-01' }, who);
    await add({ kind: 'license', number: 'L-1', expiresOn: '2029-01-01' }, who);
    await add({ kind: 'license', number: 'L-2' }, who);
    await add({ kind: 'w9', receivedOn: '2026-01-01' }, who);
    const expiries = [{ kind: 'license', expiresOn: '2029-01-01' }, { kind: 'insurance', expiresOn: '2031-01-01' }];
    const one = await call('get', `/contractors/${who.profileId}`, employee);
    expect(one.body.data.expiries).toEqual(expiries);
    expect(JSON.stringify(one.body)).not.toMatch(/P-1|L-1|Acme/);
    const { items } = (await call('get', '/contractors?pageSize=100', employee)).body.data;
    expect(items.find((c: { id: string }) => c.id === who.profileId).expiries).toEqual(expiries);
  });

  it('puts what runs out within 30 days on the dashboard of owners and admins', async () => {
    const company = await registerCompany('expiring');
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const add = async (values: object) =>
      insertRow('contractors', { company_id: company.companyId, first_name: 'A', last_name: 'B', email: `${Math.random()}@x.test`, ...values });
    const [active, off] = [await add({}), await add({ is_active: false })];
    const paper = (contractorId: string, days: number) =>
      call('post', `/contractors/${contractorId}/papers`, company, { ...policy, expiresOn: day(days) });
    for (const days of [31, 30, -5]) await paper(active, days);
    await paper(off, -5);
    const get = async (who: Session) => (await call('get', '/dashboard?timeZone=UTC', who)).body.data.papers;
    const papers = await get(company);
    expect(papers.total).toBe(2);
    expect(papers.items.map((p: { expiresOn: string }) => p.expiresOn)).toEqual([day(-5), day(30)]);
    expect(papers.items[0]).toEqual({ id: expect.any(String), kind: 'insurance', expiresOn: day(-5), contractorId: active, contractorName: 'A B' });
    expect(await get(await createUserAndLogin(company.companyId, 'admin'))).toEqual(papers);
    expect(await get(await createUserAndLogin(company.companyId, 'employee'))).toBeUndefined();
  });
});
