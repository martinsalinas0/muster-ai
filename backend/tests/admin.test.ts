import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app, bearer, createUserAndLogin, login, registerCompany, withRefresh, type Session } from './setup/helpers.ts';

type Member = Session & { profileId: string | null };
let owner: Session;
let admin: Member;
let other: Session;

beforeAll(async () => {
  owner = await registerCompany('adm-a');
  admin = await createUserAndLogin(owner.companyId, 'admin');
  other = await registerCompany('adm-b');
});

const setRole = (s: Session, id: string | null, role: string) =>
  request(app).put(`/employees/${id}/role`).set(bearer(s)).send({ role });

describe('choosing admins', () => {
  it('promotes and demotes an employee, ending their sessions each time', async () => {
    const person = await createUserAndLogin(owner.companyId, 'employee');
    expect((await request(app).get('/invoices').set(bearer(person))).status).toBe(403);

    const promoted = await setRole(owner, person.profileId, 'admin');
    expect(promoted.status).toBe(200);
    expect(promoted.body.data).toMatchObject({ id: person.profileId, role: 'admin' });
    expect((await request(app).post('/auth/refresh').set(withRefresh(person.refreshToken))).status).toBe(401);
    const asAdmin = await login(person.email);
    expect((await request(app).get('/invoices').set(bearer(asAdmin))).status).toBe(200);
    const me = await request(app).get('/auth/me').set(bearer(asAdmin));
    expect(me.body.data).toMatchObject({ user: { role: 'admin' }, profile: { type: 'employee', id: person.profileId } });

    expect((await setRole(owner, person.profileId, 'employee')).body.data.role).toBe('employee');
    expect((await request(app).post('/auth/refresh').set(withRefresh(asAdmin.refreshToken))).status).toBe(401);
    expect((await request(app).get('/invoices').set(bearer(await login(person.email)))).status).toBe(403);
  });

  it('is only for owners, within their company, and never makes an owner', async () => {
    expect((await setRole(admin, admin.profileId, 'employee')).status).toBe(403);
    expect((await setRole(other, admin.profileId, 'employee')).status).toBe(404);
    for (const role of ['owner', 'customer', '']) expect((await setRole(owner, admin.profileId, role)).status).toBe(400);
    expect((await request(app).get(`/employees/${admin.profileId}`).set(bearer(owner))).body.data.role).toBe('admin');
  });
});

describe('an admin', () => {
  it('sees money and manages contractors and customers', async () => {
    const dashboard = await request(app).get('/dashboard').set(bearer(admin));
    expect(dashboard.body.data.money).toBeDefined();
    for (const path of ['/customers', '/contractors']) {
      const made = await request(app).post(path).set(bearer(admin)).send({ firstName: 'New', lastName: 'Person', email: 'new@example.test' });
      expect(made.status).toBe(201);
      expect((await request(app).delete(`${path}/${made.body.data.id}`).set(bearer(admin))).status).toBe(200);
    }
  });

  it('adds employees, but not as admins', async () => {
    const add = (body: Record<string, unknown>) =>
      request(app)
        .post('/employees')
        .set(bearer(admin))
        .send({ firstName: 'New', lastName: 'Person', email: 'added.by.admin@example.test', password: 'long-enough-1', ...body });
    expect((await add({ role: 'admin' })).status).toBe(400);
    const made = await add({});
    expect(made.status).toBe(201);
    expect(made.body.data.role).toBe('employee');
  });

  it('cannot change employees, logins, or the company', async () => {
    const person = await createUserAndLogin(owner.companyId, 'employee');
    const as = (r: request.Test) => r.set(bearer(admin));
    expect((await as(request(app).get('/employees'))).status).toBe(200);
    expect((await as(request(app).patch(`/employees/${person.profileId}`)).send({ firstName: 'x' })).status).toBe(403);
    expect((await as(request(app).delete(`/employees/${person.profileId}`))).status).toBe(403);
    expect((await as(request(app).get(`/users/${person.userId}`))).status).toBe(403);
    expect((await as(request(app).put(`/users/${owner.userId}/password`)).send({ password: 'long-enough-1' })).status).toBe(403);
    expect((await as(request(app).patch('/auth/company')).send({ name: 'Mine now' })).status).toBe(403);
  });

  it('is shut out when deactivated, like any employee', async () => {
    const person = await createUserAndLogin(owner.companyId, 'admin');
    await request(app).patch(`/employees/${person.profileId}`).set(bearer(owner)).send({ isActive: false });
    const res = await request(app).post('/auth/login').send({ email: person.email, password: 'correct-horse-battery' });
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
  });
});
