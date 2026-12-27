import { describe, expect, it } from 'vitest';
import { companyRequestsHref, isExpired, readAccessRequest, readCompanyFilters } from '../src/lib/company-requests';

const filled = { firstName: ' Zed ', lastName: 'Quill', companyName: 'Quill Roofing', email: 'zed@example.test' };

describe('the form', () => {
  it('trims what was typed, and leaves out a size that was not chosen', () => {
    expect(readAccessRequest({ ...filled, message: 'One\r\nTwo ', teamSize: '' })).toEqual({
      body: { ...filled, firstName: 'Zed', phone: '', trade: '', message: 'One\nTwo', website: '', teamSize: null, plan: null },
    });
    expect(readAccessRequest({ ...filled, teamSize: '2-5' })).toMatchObject({ body: { teamSize: '2-5' } });
  });

  it('names every field that is missing', () => {
    const read = readAccessRequest({ firstName: ' ', phone: '1' });
    expect('errors' in read && Object.keys(read.errors)).toEqual(['firstName', 'lastName', 'companyName', 'email']);
  });
});

describe('the list', () => {
  it('reads the address of the page, and ignores nonsense', () => {
    const read = (query: string) => readCompanyFilters(new URLSearchParams(query));
    expect(read('status=invited&page=2')).toEqual({ status: 'invited', page: 2 });
    expect(read('status=accepted&page=-1')).toEqual({ status: '', page: 1 });
    expect(companyRequestsHref(read('status=invited&page=2'))).toBe('/company-requests?status=invited&page=2');
    expect(companyRequestsHref({})).toBe('/company-requests');
  });
});

it('knows when an invitation has run out', () => {
  const inviteExpiresAt = '2026-12-27T00:00:00Z';
  const at = Date.parse(inviteExpiresAt);
  expect(isExpired({ status: 'invited', inviteExpiresAt }, at)).toBe(true);
  expect(isExpired({ status: 'invited', inviteExpiresAt }, at - 1)).toBe(false);
  expect(isExpired({ status: 'joined', inviteExpiresAt: null }, at)).toBe(false);
});
