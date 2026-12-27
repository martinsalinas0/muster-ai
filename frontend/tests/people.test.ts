import { describe, expect, it } from 'vitest';
import type { User } from '../src/lib/api';
import {
  addressOf,
  canAdd,
  canManage,
  isKind,
  personQuery,
  readPersonFilters,
  readPersonForm,
  type Person,
} from '../src/lib/people';

const contractor: Person = {
  id: 'p',
  name: 'Hill Country',
  email: 'office@example.test',
  phone: null,
  trade: 'HVAC',
  notes: 'One\nTwo',
  isActive: true,
};
const same = { name: 'Hill Country', email: 'office@example.test', phone: '', trade: 'HVAC', notes: 'One\r\nTwo' };

describe('adding a person', () => {
  it('gives a customer a login only when asked', () => {
    const typed = { name: ' Casey ', 'account.email': 'c@example.test', 'account.password': ' spaces kept ' };
    expect(readPersonForm('customers', typed)).not.toHaveProperty('account');
    expect(readPersonForm('customers', { ...typed, hasLogin: 'on' })).toMatchObject({
      name: 'Casey',
      account: { email: 'c@example.test', password: ' spaces kept ' },
    });
  });

  it('always gives an employee a login', () => {
    const typed = { name: 'Amy', 'account.email': 'a@example.test', 'account.password': 'secret-pass' };
    expect(readPersonForm('employees', typed)).toEqual({
      name: 'Amy',
      phone: '',
      jobTitle: '',
      email: 'a@example.test',
      password: 'secret-pass',
    });
  });
});

describe('editing a person', () => {
  it('sends only what changed, and never a login', () => {
    expect(readPersonForm('contractors', same, contractor)).toEqual({});
    const typed = { ...same, trade: '', phone: '555', hasLogin: 'on', 'account.password': 'x' };
    expect(readPersonForm('contractors', typed, contractor)).toEqual({ trade: '', phone: '555' });
  });
});

describe('list filters', () => {
  const read = (kind: 'customers' | 'employees', query: string) => readPersonFilters(kind, new URLSearchParams(query));

  it('survive a round trip', () => {
    const filters = { search: 'a & b', isActive: 'false' as const, page: 2 };
    expect(read('employees', personQuery(filters))).toEqual(filters);
  });

  it('ignore what the API would refuse', () => {
    const defaults = { search: '', isActive: '', page: 1 };
    expect(read('employees', 'isActive=maybe&page=0')).toEqual(defaults);
    expect(read('customers', 'isActive=true')).toEqual(defaults);
  });
});

it('lets employees manage customers only', () => {
  const as = (role: User['role']) => ({ role }) as User;
  expect(canManage(as('owner'), 'employees')).toBe(true);
  expect(canManage(as('admin'), 'contractors')).toBe(true);
  expect(canManage(as('admin'), 'employees')).toBe(false);
  expect(canManage(as('employee'), 'customers')).toBe(false);
  expect(canManage(as('employee'), 'employees')).toBe(false);
  expect(canManage(as('employee'), 'contractors')).toBe(false);
  expect(canManage(as('customer'), 'customers')).toBe(false);
  expect((['owner', 'admin', 'employee', 'contractor', 'customer'] as const).filter((role) => canAdd(as(role)))).toEqual([
    'owner',
    'admin',
  ]);
});

it('knows the kinds and nothing else', () => {
  expect(isKind('customers')).toBe(true);
  for (const text of ['jobs', 'constructor', '']) expect(isKind(text)).toBe(false);
});

it('writes an address on one line', () => {
  expect(addressOf({ id: 'p', name: 'x', addressLine1: '12 Oak St', city: 'Austin', state: 'TX', postalCode: '78704' })).toBe(
    '12 Oak St, Austin, TX 78704',
  );
  expect(addressOf(contractor)).toBe('');
});
