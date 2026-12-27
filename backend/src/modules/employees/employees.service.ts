import { pool, withTransaction } from '../../db/pool.ts';
import type { AuthContext } from '../../auth/roles.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import { changesName } from '../../lib/names.ts';
import { paginated } from '../../lib/pagination.ts';
import { hashPassword } from '../../lib/passwords.ts';
import { deleteAllUserRefreshTokens, insertUser, lockUser, revokeAllUserRefreshTokens, setRole as setUserRole } from '../auth/auth.repo.ts';
import { deleteUser, isUniqueViolation, renameUser } from '../users/users.repo.ts';
import * as repo from './employees.repo.ts';
import type { CreateEmployeeInput, ListEmployeesInput, UpdateEmployeeInput } from './employees.schemas.ts';

export async function list(auth: AuthContext, q: ListEmployeesInput) {
  const { items, total } = await repo.list(pool, auth.companyId, q);
  return paginated(items, q, total);
}

export async function get(auth: AuthContext, id: string) {
  const employee = await repo.findById(pool, auth.companyId, id);
  if (!employee) throw notFound('Employee');
  return employee;
}

/** Creates an employee and its login in one transaction. */
export async function create(auth: AuthContext, input: CreateEmployeeInput) {
  const passwordHash = await hashPassword(input.password);
  try {
    return await withTransaction(async (client) => {
      const user = await insertUser(client, auth.companyId, {
        email: input.email,
        passwordHash,
        role: 'employee',
        firstName: input.firstName,
        lastName: input.lastName,
      });
      const id = await repo.insert(client, auth.companyId, {
        userId: user.id,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone ?? null,
        jobTitle: input.jobTitle ?? null,
      });
      return (await repo.findById(client, auth.companyId, id))!;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Email is already registered');
    throw err;
  }
}

/** Updates an employee. Deactivating also ends all of their sessions. */
export async function update(auth: AuthContext, id: string, input: UpdateEmployeeInput) {
  return withTransaction(async (client) => {
    const found = await repo.update(client, auth.companyId, id, input);
    const employee = found ? await repo.findById(client, auth.companyId, id) : undefined;
    if (!employee) throw notFound('Employee');
    if (changesName(input)) await renameUser(client, auth.companyId, employee.userId, employee);
    if (input.isActive === false) await revokeAllUserRefreshTokens(client, auth.companyId, employee.userId);
    return employee;
  });
}

/**
 * Makes an employee an admin, or an employee again. Ends their sessions, so
 * they log in with the new rights. An access token already issued keeps the
 * old ones until it expires.
 */
export async function setRole(auth: AuthContext, id: string, role: repo.EmployeeRole) {
  return withTransaction(async (client) => {
    const employee = await repo.findById(client, auth.companyId, id);
    if (!employee) throw notFound('Employee');
    const user = await lockUser(client, auth.companyId, employee.userId);
    if (!user) throw notFound('Employee');
    if (user.role !== role) {
      await setUserRole(client, auth.companyId, user.id, role);
      await deleteAllUserRefreshTokens(client, auth.companyId, user.id);
    }
    return { ...employee, role };
  });
}

/** Deletes an employee and its login. Their jobs become unassigned. */
export async function remove(auth: AuthContext, id: string) {
  await withTransaction(async (client) => {
    const deleted = await repo.remove(client, auth.companyId, id);
    if (!deleted) throw notFound('Employee');
    await deleteUser(client, auth.companyId, deleted.user_id);
  });
  return { id, deleted: true as const };
}
