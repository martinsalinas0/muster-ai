import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env.ts';
import { pool } from '../src/db/pool.ts';
import { settleBackground } from '../src/lib/background.ts';
import { createR2Storage, photoKey, testPhotos } from '../src/lib/photo-storage.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';
import { insertRow, pgErrorCode } from './setup/sql.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let admin: Member;
let employee: Member;
let contractor: Member;
let customer: Member;
let otherContractor: Member;
let otherCompany: Session;
let jobId: string;

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const MISSING = '00000000-0000-4000-8000-000000000000';

beforeAll(async () => {
  owner = await registerCompany('photos');
  otherCompany = await registerCompany('photos-b');
  const add = (role: 'admin' | 'employee' | 'contractor' | 'customer') => createUserAndLogin(owner.companyId, role);
  [admin, employee, contractor, customer, otherContractor] = [
    await add('admin'),
    await add('employee'),
    await add('contractor'),
    await add('customer'),
    await add('contractor'),
  ];
});

beforeEach(async () => {
  jobId = await insertRow('jobs', {
    company_id: owner.companyId,
    customer_id: customer.profileId,
    contractor_id: contractor.profileId,
    title: 'Job',
  });
});

const profile = () => `/customers/${customer.profileId}/photos`;
const onJob = () => `/jobs/${jobId}/photos`;
const get = (s: Session, path: string) => request(app).get(path).set(bearer(s));
const send = (s: Session, path: string, body: Buffer = JPEG) =>
  request(app).post(path).set(bearer(s)).set('Content-Type', 'image/jpeg').send(body);
const patch = (s: Session, path: string, body: object) => request(app).patch(path).set(bearer(s)).send(body);
const del = (s: Session, path: string) => request(app).delete(path).set(bearer(s));
const attach = (s: Session, photoIds: string[], job = jobId) =>
  request(app).put(`/jobs/${job}/profile-photos`).set(bearer(s)).send({ photoIds });

async function added(s: Session, path: string): Promise<string> {
  const res = await send(s, path);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data.id;
}
const addShared = (s: Session) => added(s, `${onJob()}?visibleToCustomer=true`);
const addInternal = (s: Session) => added(s, `${onJob()}?visibleToCustomer=false`);
const idsFor = async (s: Session, path = onJob()) =>
  (await get(s, path)).body.data.items.map((p: { id: string }) => p.id).sort();
const stored = (id: string) => testPhotos.has(photoKey(owner.companyId, id));

describe('photos in a customer profile', () => {
  it('are added, described, and deleted by owners and admins', async () => {
    for (const s of [owner, admin]) {
      const id = await added(s, profile());
      const file = await get(s, `${profile()}/${id}/file`);
      expect(file.headers['content-type']).toBe('image/jpeg');
      expect(file.headers['cache-control']).toContain('no-store');
      expect(file.body).toEqual(JPEG);
      const named = await patch(s, `${profile()}/${id}`, { caption: ' Water heater ' });
      expect(named.body.data).toMatchObject({ id, caption: 'Water heater', fromProfile: true, canChange: true });
      expect(named.body.data).not.toHaveProperty('uploadedByUserId');
      expect((await del(s, `${profile()}/${id}`)).status).toBe(200);
      await settleBackground();
      expect(stored(id)).toBe(false);
      expect((await get(s, `${profile()}/${id}/file`)).status).toBe(404);
    }
  });

  it('can be seen but not changed by employees', async () => {
    const id = await added(owner, profile());
    const list = await get(employee, profile());
    expect(list.body.data.items.find((p: { id: string }) => p.id === id)).toMatchObject({ canChange: false });
    expect((await get(employee, `${profile()}/${id}/file`)).status).toBe(200);
    expect((await send(employee, profile())).status).toBe(403);
    expect((await patch(employee, `${profile()}/${id}`, { caption: 'x' })).status).toBe(403);
    expect((await del(employee, `${profile()}/${id}`)).status).toBe(403);
  });

  it('are closed to the customer and to contractors, attached or not', async () => {
    const id = await added(owner, profile());
    expect((await attach(owner, [id])).status).toBe(200);
    for (const s of [customer, contractor]) {
      expect((await get(s, profile())).status).toBe(403);
      expect((await get(s, `${profile()}/${id}/file`)).status).toBe(403);
      expect((await send(s, profile())).status).toBe(403);
      expect((await patch(s, `${profile()}/${id}`, { caption: 'x' })).status).toBe(403);
      expect((await del(s, `${profile()}/${id}`)).status).toBe(403);
    }
  });

  it('can never be marked as visible to the customer', async () => {
    const id = await added(owner, profile());
    expect((await patch(owner, `${profile()}/${id}`, { visibleToCustomer: true })).status).toBe(400);
    expect((await send(owner, `${profile()}?visibleToCustomer=true`)).status).toBe(400);
    expect(await pgErrorCode(pool.query('UPDATE photos SET visible_to_customer = true WHERE id = $1', [id]))).toBe('23514');
  });
});

describe('profile photos attached to a job', () => {
  it('reach the contractor on that job only, and never the customer', async () => {
    const [shown, kept] = [await added(owner, profile()), await added(owner, profile())];
    expect(await idsFor(contractor)).toEqual([]);
    expect((await attach(admin, [shown])).status).toBe(200);

    expect(await idsFor(contractor)).toEqual([shown]);
    expect(await idsFor(employee)).toEqual([shown]);
    expect((await get(contractor, `${onJob()}/${shown}/file`)).status).toBe(200);
    expect((await get(contractor, `${onJob()}/${kept}/file`)).status).toBe(404);
    expect((await get(otherContractor, onJob())).status).toBe(404);
    expect((await get(otherContractor, `${onJob()}/${shown}/file`)).status).toBe(404);

    const seen = await get(customer, onJob());
    expect(seen.body.data).toMatchObject({ items: [], pagination: { total: 0 } });
    expect((await get(customer, `${onJob()}/${shown}/file`)).status).toBe(404);

    // Nobody changes a profile photo through a job.
    for (const s of [owner, contractor]) {
      expect((await patch(s, `${onJob()}/${shown}`, { visibleToCustomer: true })).status).toBe(404);
      expect((await del(s, `${onJob()}/${shown}`)).status).toBe(404);
    }
    expect((await attach(owner, [])).status).toBe(200);
    expect(await idsFor(contractor)).toEqual([]);
    expect(stored(shown)).toBe(true);
  });

  it('are chosen by owners and admins, from that customer only', async () => {
    const id = await added(owner, profile());
    for (const s of [employee, contractor, customer]) expect((await attach(s, [id])).status).toBe(403);
    const someoneElse = await insertRow('customers', { company_id: owner.companyId, business_name: 'Else' });
    const wrong = await added(owner, `/customers/${someoneElse}/photos`);
    await attach(owner, [id]);
    for (const bad of [wrong, MISSING, await addInternal(owner)]) {
      const res = await attach(owner, [id, bad]);
      expect(res.status).toBe(422);
      expect(res.body.error).toMatchObject({ code: 'INVALID_REFERENCE', details: { field: 'photoIds' } });
    }
    // A refused choice leaves the one before.
    expect(await idsFor(contractor)).toContain(id);
  });

  it('can be chosen while creating the job, all or nothing', async () => {
    const id = await added(owner, profile());
    const create = (s: Session, profilePhotoIds: string[]) =>
      request(app).post('/jobs').set(bearer(s)).send({ customerId: customer.profileId, title: 'With photos', profilePhotoIds });
    const made = await create(owner, [id, id]);
    expect(made.status).toBe(201);
    expect(await idsFor(owner, `/jobs/${made.body.data.id}/photos`)).toEqual([id]);
    expect((await create(employee, [id])).status).toBe(403);
    expect((await create(employee, [])).status).toBe(201);
    const count = async () => (await pool.query('SELECT count(*)::int AS n FROM jobs')).rows[0].n;
    const before = await count();
    expect((await create(owner, [id, MISSING])).status).toBe(422);
    expect(await count()).toBe(before);
  });
});

describe('photos taken on a job', () => {
  it('are added by staff and the assigned contractor, who all see both kinds', async () => {
    const shared = [await addShared(owner), await addShared(contractor)];
    const internal = [await addInternal(admin), await addInternal(employee)];
    for (const s of [owner, admin, employee, contractor]) {
      expect(await idsFor(s)).toEqual([...shared, ...internal].sort());
    }
    expect((await send(customer, `${onJob()}?visibleToCustomer=true`)).status).toBe(403);
    expect((await send(otherContractor, `${onJob()}?visibleToCustomer=true`)).status).toBe(404);
  });

  it('reach the customer only when shared, with nothing about the rest', async () => {
    const shared = await addShared(contractor);
    const internal = await addInternal(contractor);
    const seen = (await get(customer, onJob())).body.data;
    expect(seen.pagination.total).toBe(1);
    expect(Object.keys(seen.items[0]).sort()).toEqual(['caption', 'createdAt', 'id', 'uploadedByName']);
    expect((await get(customer, `${onJob()}/${shared}/file`)).status).toBe(200);
    expect((await get(customer, `${onJob()}/${internal}/file`)).status).toBe(404);

    await patch(contractor, `${onJob()}/${internal}`, { visibleToCustomer: true });
    await patch(contractor, `${onJob()}/${shared}`, { visibleToCustomer: false });
    expect(await idsFor(customer)).toEqual([internal]);
    const stranger = await createUserAndLogin(owner.companyId, 'customer');
    expect((await get(stranger, onJob())).status).toBe(404);
    expect((await get(stranger, `${onJob()}/${internal}/file`)).status).toBe(404);
  });

  it('are changed and deleted by whoever added them, and by owners and admins', async () => {
    const [byEmployee, byContractor] = [await addInternal(employee), await addInternal(contractor)];
    const cases = [
      [employee, byContractor],
      [contractor, byEmployee],
    ] as const;
    for (const [s, id] of cases) {
      expect((await patch(s, `${onJob()}/${id}`, { visibleToCustomer: true })).status).toBe(404);
      expect((await del(s, `${onJob()}/${id}`)).status).toBe(404);
    }
    expect((await del(customer, `${onJob()}/${byEmployee}`)).status).toBe(403);
    expect((await patch(employee, `${onJob()}/${byEmployee}`, { caption: 'Done' })).body.data.caption).toBe('Done');
    expect((await patch(admin, `${onJob()}/${byContractor}`, { visibleToCustomer: true })).status).toBe(200);
    expect((await del(contractor, `${onJob()}/${byContractor}`)).status).toBe(200);
    expect((await del(admin, `${onJob()}/${byEmployee}`)).status).toBe(200);
    await settleBackground();
    expect(stored(byEmployee) || stored(byContractor)).toBe(false);
  });

  it('are out of reach for a contractor who is taken off the job', async () => {
    const id = await addInternal(contractor);
    await patch(owner, `/jobs/${jobId}`, { contractorId: otherContractor.profileId });
    expect((await get(contractor, `${onJob()}/${id}/file`)).status).toBe(404);
    expect((await del(contractor, `${onJob()}/${id}`)).status).toBe(404);
    expect(await idsFor(otherContractor)).toEqual([id]);
  });

  it('stop being shared, and lose the profile photos, when the job moves to another customer', async () => {
    const shared = await addShared(owner);
    const fromProfile = await added(owner, profile());
    await attach(owner, [fromProfile]);
    const next = await createUserAndLogin(owner.companyId, 'customer');
    await patch(owner, `/jobs/${jobId}`, { title: 'Same customer' });
    expect(await idsFor(owner)).toEqual([shared, fromProfile].sort());
    expect((await patch(owner, `/jobs/${jobId}`, { customerId: next.profileId })).status).toBe(200);
    expect(await idsFor(next)).toEqual([]);
    expect(await idsFor(owner)).toEqual([shared]);
  });

  it('go with the job, while profile photos stay', async () => {
    const taken = await addShared(owner);
    const fromProfile = await added(owner, profile());
    await attach(owner, [fromProfile]);
    expect((await del(owner, `/jobs/${jobId}`)).status).toBe(200);
    await settleBackground();
    expect([stored(taken), stored(fromProfile)]).toEqual([false, true]);
  });
});

describe('photo limits and input', () => {
  it('accepts only JPEG pictures up to 5 MB', async () => {
    const path = `${onJob()}?visibleToCustomer=false`;
    const before = testPhotos.size;
    expect((await send(owner, path, Buffer.from('<svg onload="x">'))).status).toBe(400);
    expect((await send(owner, path, Buffer.alloc(0))).status).toBe(400);
    expect((await request(app).post(path).set(bearer(owner)).set('Content-Type', 'image/png').send(JPEG)).status).toBe(400);
    const big = Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]);
    expect((await send(owner, path, big)).status).toBe(413);
    expect(testPhotos.size).toBe(before);
  });

  it('asks who can see a job photo, and refuses unknown input', async () => {
    expect((await send(owner, onJob())).status).toBe(400);
    expect((await send(owner, `${onJob()}?visibleToCustomer=true&companyId=${owner.companyId}`)).status).toBe(400);
    const id = await addInternal(owner);
    for (const body of [{}, { caption: 'x'.repeat(301) }, { jobId: MISSING }]) {
      expect((await patch(owner, `${onJob()}/${id}`, body)).status).toBe(400);
    }
    expect((await request(app).get(`${onJob()}/${id}/file`)).status).toBe(401);
  });

  it('stops at 100 photos on a job', async () => {
    await pool.query(
      `INSERT INTO photos (company_id, job_id, uploaded_by_name) SELECT $1, $2, 'Test' FROM generate_series(1, 100)`,
      [owner.companyId, jobId],
    );
    expect((await send(owner, `${onJob()}?visibleToCustomer=false`)).status).toBe(409);
  });

  it('deletes the profile photos with the customer', async () => {
    const id = await insertRow('customers', { company_id: owner.companyId, business_name: 'Leaving' });
    const photo = await added(owner, `/customers/${id}/photos`);
    expect((await del(owner, `/customers/${id}`)).status).toBe(200);
    await settleBackground();
    expect(stored(photo)).toBe(false);
  });
});

describe('photo tenant isolation', () => {
  it("company B cannot see, add, change, delete, or attach company A's photos", async () => {
    const [mine, taken] = [await added(owner, profile()), await addShared(owner)];
    for (const [base, id] of [[profile(), mine], [onJob(), taken]] as const) {
      expect((await get(otherCompany, base)).status).toBe(404);
      expect((await get(otherCompany, `${base}/${id}/file`)).status).toBe(404);
      expect((await patch(otherCompany, `${base}/${id}`, { caption: 'x' })).status).toBe(404);
      expect((await del(otherCompany, `${base}/${id}`)).status).toBe(404);
    }
    expect((await send(otherCompany, profile())).status).toBe(404);
    expect((await send(otherCompany, `${onJob()}?visibleToCustomer=true`)).status).toBe(404);
    expect((await attach(otherCompany, [mine])).status).toBe(404);

    const theirs = await insertRow('customers', { company_id: otherCompany.companyId, business_name: 'Theirs' });
    const theirJob = await insertRow('jobs', { company_id: otherCompany.companyId, customer_id: theirs, title: 'Theirs' });
    expect((await attach(otherCompany, [mine], theirJob)).status).toBe(422);
    expect(stored(mine) && stored(taken)).toBe(true);
  });
});

describe('photo storage in R2', () => {
  const config = { accountId: 'a'.repeat(32), bucket: 'pictures', accessKeyId: 'key-id', secretAccessKey: 'very-secret' };

  it('signs each request without sending the secret', async () => {
    const fake = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(null, { status: 200 }));
    await createR2Storage(config, fake as typeof fetch).save('c/p.jpg', JPEG);
    const [url, init] = fake.mock.calls[0]!;
    expect(url).toBe(`https://${'a'.repeat(32)}.r2.cloudflarestorage.com/pictures/c/p.jpg`);
    expect(new Headers(init?.headers).get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=key-id\/\d{8}\/auto\/s3\/aws4_request, .*Signature=[0-9a-f]{64}$/);
    expect(JSON.stringify(init?.headers)).not.toContain(config.secretAccessKey);
  });

  it('tells a missing picture from a failure', async () => {
    const answering = (status: number) =>
      createR2Storage(config, (async () => new Response('details', { status })) as typeof fetch);
    expect(await answering(404).read('x')).toBeNull();
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const status of [403, 500]) {
      await expect(answering(status).read('x')).rejects.toMatchObject({ status: 502, code: 'PHOTO_STORAGE_FAILED' });
    }
    quiet.mockRestore();
  });

  it('needs all four settings or none', () => {
    const base = { NODE_ENV: 'development', DATABASE_URL: 'postgres://h/muster', JWT_ACCESS_SECRET: 'x'.repeat(32) };
    expect(loadEnv(base).r2).toBeNull();
    expect(() => loadEnv({ ...base, R2_BUCKET_NAME: 'pictures' })).toThrow(/R2_ACCOUNT_ID: required/);
    const all = { R2_ACCOUNT_ID: config.accountId, R2_BUCKET_NAME: 'pictures', R2_ACCESS_KEY_ID: 'a', R2_SECRET_ACCESS_KEY: 'b' };
    expect(loadEnv({ ...base, ...all }).r2?.bucket).toBe('pictures');
  });
});
