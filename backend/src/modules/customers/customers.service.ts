import { pool, withTransaction } from '../../db/pool.ts';
import type { AuthContext } from '../../auth/roles.ts';
import type { Scope } from '../../auth/permissions.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import { assertStillNamed, changesName } from '../../lib/names.ts';
import { paginated } from '../../lib/pagination.ts';
import { hashPassword } from '../../lib/passwords.ts';
import { removePhotoFiles } from '../../lib/photo-storage.ts';
import { insertUser } from '../auth/auth.repo.ts';
import type { CustomerAccess } from '../customer-access/customer-access.repo.ts';
import { customerAccessOf } from '../customer-access/customer-access.service.ts';
import { customerHasInvoices } from '../invoices/invoices.repo.ts';
import { idsIn as photoIdsIn } from '../photos/photos.repo.ts';
import { findMain as findMainPlace } from '../places/places.repo.ts';
import { followAddress } from '../places/places.service.ts';
import { customerHasQuotes } from '../quotes/quotes.repo.ts';
import { deleteUser, isForeignKeyViolation, isUniqueViolation, lockPerson, renameUser } from '../users/users.repo.ts';
import * as repo from './customers.repo.ts';
import type { CreateCustomerInput, ListCustomersInput, UpdateCustomerInput } from './customers.schemas.ts';

const visibility = (auth: AuthContext, scope: Scope): repo.Visibility =>
  scope === 'own' ? { onlyUserId: auth.userId } : {};

// Notes are internal to the company: a customer never sees their own.
const OWN_RECORD: CustomerAccess = { phone: true, email: true, address: true, notes: false };

const accessFor = async (auth: AuthContext, scope: Scope) =>
  scope === 'own' ? OWN_RECORD : customerAccessOf(pool, auth);

/** Leaves out what the caller may not see, so that it differs from a field that is empty. */
function present(customer: repo.Customer, access: CustomerAccess) {
  const { phone, email, addressLine1, addressLine2, city, state, postalCode, notes, ...always } = customer;
  return {
    ...always,
    ...(access.phone && { phone }),
    ...(access.email && { email }),
    ...(access.address && { addressLine1, addressLine2, city, state, postalCode }),
    ...(access.notes && { notes }),
  };
}

export async function list(auth: AuthContext, scope: Scope, q: ListCustomersInput) {
  const access = await accessFor(auth, scope);
  const { items, total } = await repo.list(pool, auth.companyId, q, visibility(auth, scope), access);
  return paginated(
    items.map((c) => present(c, access)),
    q,
    total,
  );
}

export async function get(auth: AuthContext, scope: Scope, id: string) {
  const customer = await repo.findById(pool, auth.companyId, id, visibility(auth, scope));
  if (!customer) throw notFound('Customer');
  return present(customer, await accessFor(auth, scope));
}

/** Creates a customer, optionally with a customer login, in one transaction. */
export async function create(auth: AuthContext, input: CreateCustomerInput) {
  const { account, ...fields } = input;
  const name = {
    firstName: fields.firstName ?? null,
    lastName: fields.lastName ?? null,
    businessName: fields.businessName ?? null,
  };
  const passwordHash = account ? await hashPassword(account.password) : null;
  try {
    return await withTransaction(async (client) => {
      let userId: string | null = null;
      if (account && passwordHash) {
        const user = await insertUser(client, auth.companyId, {
          email: account.email,
          passwordHash,
          role: 'customer',
          ...name,
        });
        userId = user.id;
      }
      return repo.insert(client, auth.companyId, {
        userId,
        ...name,
        email: fields.email ?? account?.email ?? null,
        phone: fields.phone ?? null,
        addressLine1: fields.addressLine1 ?? null,
        addressLine2: fields.addressLine2 ?? null,
        city: fields.city ?? null,
        state: fields.state ?? null,
        postalCode: fields.postalCode ?? null,
        notes: fields.notes ?? null,
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('Email is already registered');
    throw err;
  }
}

export async function update(auth: AuthContext, id: string, input: UpdateCustomerInput) {
  return withTransaction(async (client) => {
    const renaming = changesName(input);
    const current = renaming && (await lockPerson(client, auth.companyId, 'customers', id));
    if (current) assertStillNamed(current, input);
    const before = await findMainPlace(client, auth.companyId, id);
    const customer = await repo.update(client, auth.companyId, id, input);
    if (!customer) throw notFound('Customer');
    const after = await findMainPlace(client, auth.companyId, id);
    if (before && after) await followAddress(client, auth, after.id, before.address, after.address);
    if (renaming && customer.userId) await renameUser(client, auth.companyId, customer.userId, customer);
    return customer;
  });
}

/** Deletes a customer and its login. Refuses while the customer has jobs, invoices, or quotes. */
export async function remove(auth: AuthContext, id: string) {
  let photoIds: string[] = [];
  try {
    await withTransaction(async (client) => {
      const existing = await repo.findById(client, auth.companyId, id);
      if (!existing) throw notFound('Customer');
      if (await repo.hasJobs(client, auth.companyId, id)) {
        throw conflict('Customer has jobs and cannot be deleted');
      }
      if (await customerHasInvoices(client, auth.companyId, id)) {
        throw conflict('Customer has invoices and cannot be deleted');
      }
      if (await customerHasQuotes(client, auth.companyId, id)) {
        throw conflict('Customer has quotes and cannot be deleted');
      }
      photoIds = await photoIdsIn(client, auth.companyId, { in: 'profile', id });
      const deleted = await repo.remove(client, auth.companyId, id);
      if (deleted?.user_id) await deleteUser(client, auth.companyId, deleted.user_id);
    });
  } catch (err) {
    // One created concurrently is caught by the foreign key.
    if (isForeignKeyViolation(err)) throw conflict('Customer has jobs, invoices, or quotes and cannot be deleted');
    throw err;
  }
  removePhotoFiles(auth.companyId, photoIds);
  return { id, deleted: true as const };
}
