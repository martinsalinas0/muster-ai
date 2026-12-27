import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { mailer } from '../src/lib/email.ts';
import { app, bearer, createUserAndLogin, registerCompany, type Session } from './setup/helpers.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let employee: Member;
let contractor: Member;
let customer: Member;
let other: Session;

beforeAll(async () => {
  owner = await registerCompany('hist-a');
  employee = await createUserAndLogin(owner.companyId, 'employee');
  contractor = await createUserAndLogin(owner.companyId, 'contractor');
  customer = await createUserAndLogin(owner.companyId, 'customer');
  other = await registerCompany('hist-b');
});

const history = (s: Session, id: string, query = '') => request(app).get(`/jobs/${id}/history${query}`).set(bearer(s));
const entries = async (id: string) => (await history(owner, id)).body.data.items;
const patch = async (s: Session, id: string, body: Record<string, unknown>) => {
  const res = await request(app).patch(`/jobs/${id}`).set(bearer(s)).send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data;
};
const create = async (body: Record<string, unknown> = {}) => {
  const res = await request(app).post('/jobs').set(bearer(owner)).send({ customerId: customer.profileId, title: 'Leak', ...body });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
};
const START = '2099-01-05T15:00:00.000Z';

describe('GET /jobs/:id/history', () => {
  it('says who changed what, newest first', async () => {
    const id = await create({ amountCents: 100 });
    await patch(employee, id, { assignedEmployeeId: employee.profileId, scheduledStart: START, title: 'Leak' });
    await patch(owner, id, { amountCents: 250, description: 'SECRET TEXT', contractorId: contractor.profileId });
    await patch(contractor, id, { status: 'in_progress' });
    // Nothing differs, so nothing is kept.
    await patch(owner, id, { status: 'in_progress', scheduledStart: START });

    const items = await entries(id);
    expect(items.map((i: { action: string; byName: string }) => [i.action, i.byName])).toEqual([
      ['changed', 'Test contractor'],
      ['changed', 'hist-a Owner'],
      ['changed', 'Test employee'],
      ['created', 'hist-a Owner'],
    ]);
    expect(items[0].changes).toEqual([{ field: 'status', from: 'new', to: 'in_progress' }]);
    expect(items[1].changes).toEqual([
      { field: 'contractor', from: null, to: 'Test contractor' },
      { field: 'amountCents', from: 100, to: 250 },
      { field: 'description', from: null, to: null },
    ]);
    expect(items[2].changes).toEqual([
      { field: 'employee', from: null, to: 'Test employee' },
      { field: 'scheduledStart', from: null, to: START },
    ]);
    expect(JSON.stringify(items)).not.toContain('SECRET');
    expect(Object.keys(items[0]).sort()).toEqual(['action', 'byName', 'changes', 'createdAt', 'id']);

    const second = (await history(owner, id, '?page=2&pageSize=3')).body.data;
    expect(second.items).toHaveLength(1);
    expect(second.pagination).toEqual({ page: 2, pageSize: 3, total: 4, totalPages: 2 });
  });

  it('keeps names as they were, and goes away with the job', async () => {
    const helper = await createUserAndLogin(owner.companyId, 'contractor');
    const id = await create();
    await patch(owner, id, { contractorId: helper.profileId });
    await pool.query('DELETE FROM contractors WHERE id = $1', [helper.profileId]);
    expect((await entries(id))[0].changes).toEqual([{ field: 'contractor', from: null, to: 'Test contractor' }]);
    expect((await request(app).delete(`/jobs/${id}`).set(bearer(owner))).status).toBe(200);
    expect((await pool.query('SELECT 1 FROM job_changes WHERE job_id = $1', [id])).rowCount).toBe(0);
  });

  it('keeps nothing of a change that was refused', async () => {
    const id = await create();
    const res = await request(app).patch(`/jobs/${id}`).set(bearer(owner)).send({ title: 'X', contractorId: other.companyId });
    expect(res.status).toBe(422);
    expect(await entries(id)).toHaveLength(1);
  });

  it('follows a repeating job to its next visit', async () => {
    const id = await create({ scheduledStart: START, status: 'scheduled', repeat: { every: 1, unit: 'week', timeZone: 'UTC' } });
    const { nextJobId } = await patch(owner, id, { status: 'completed' });
    expect(await entries(nextJobId)).toMatchObject([{ action: 'repeated', byName: 'hist-a Owner', changes: [] }]);
    expect((await entries(id)).map((i: { action: string }) => i.action)).toEqual(['changed', 'created']);
  });

  it('says when the customer was emailed, but not when that failed', async () => {
    const id = await create({ scheduledStart: START, status: 'scheduled' });
    const send = vi.spyOn(mailer, 'send');
    const email = (kind: string) => request(app).post(`/jobs/${id}/email`).set(bearer(owner)).send({ kind, timeZone: 'UTC' });
    send.mockRejectedValueOnce(new Error('down'));
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    expect((await email('visit')).status).toBeGreaterThanOrEqual(500);
    expect(await entries(id)).toHaveLength(1);
    send.mockResolvedValue(undefined as never);
    expect((await email('visit')).status).toBe(200);
    send.mockRestore();
    expect((await entries(id))[0]).toMatchObject({ action: 'emailed', changes: [{ field: 'email', from: null, to: 'booked' }] });
  });

  it('starts with the quote that was accepted', async () => {
    const made = await request(app).post('/quotes').set(bearer(owner)).send({
      customerId: customer.profileId,
      title: 'New panel',
      issuedOn: '2026-01-01',
      expiresOn: '2099-01-01',
      items: [{ description: 'Panel', quantity: 1, unitPriceCents: 500 }],
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const { id, number } = made.body.data;
    await pool.query("UPDATE quotes SET status = 'sent', sent_at = now() WHERE id = $1", [id]);
    const { revision } = (await request(app).get(`/quotes/${id}`).set(bearer(customer))).body.data;
    const done = await request(app).post(`/quotes/${id}/accept`).set(bearer(customer)).send({ revision });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const { rows } = await pool.query('SELECT job_id FROM quotes WHERE id = $1', [id]);
    expect(await entries(rows[0].job_id)).toMatchObject([
      { action: 'created', byName: 'Test customer', changes: [{ field: 'quote', from: null, to: number }] },
    ]);
  });

  it('is only for staff of the same company', async () => {
    const id = await create({ contractorId: contractor.profileId });
    expect((await history(employee, id)).status).toBe(200);
    expect((await history(contractor, id)).status).toBe(403);
    expect((await history(customer, id)).status).toBe(403);
    expect((await request(app).get(`/jobs/${id}/history`)).status).toBe(401);
    const foreign = await history(other, id);
    const missing = await history(other, '00000000-0000-4000-8000-000000000000');
    expect(foreign.status).toBe(404);
    expect(foreign.body).toEqual(missing.body);
    expect((await history(owner, id, '?company_id=x')).status).toBe(400);
  });
});
