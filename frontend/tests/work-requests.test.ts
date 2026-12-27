import { describe, expect, it } from 'vitest';
import { ELSEWHERE, customerOf, jobFrom, newPlaceFrom, quoteFrom, readOwnRequest, readPublicRequest, requestsHref, type WorkRequest } from '../src/lib/work-requests';

const typed = { firstName: ' Rosa ', lastName: 'Delgado', phone: '503', addressLine1: '12 Elm St', description: 'Sink\r\nleaks' };

const request: WorkRequest = {
  id: 'r', name: 'Rosa Delgado', firstName: 'Rosa', lastName: 'Delgado', businessName: null, email: null, phone: '503',
  addressLine1: '12 Elm St', addressLine2: null, city: 'Salem', state: 'OR', postalCode: '97301',
  description: 'The sink leaks\nand the tap drips', preferredTime: 'Mornings', status: 'new', createdAt: '2026-12-26T10:00:00Z',
  customerId: 'c', customerName: 'Rosa D', fromCustomer: false, jobId: null, jobTitle: null, quoteId: null, quoteNumber: null, placeId: null, placeLabel: null,
};

describe('the public form', () => {
  it('sends tidied text, and the hidden field as it is', () => {
    const read = readPublicRequest({ ...typed, website: 'spam', companyId: 'x' });
    expect(read).toHaveProperty('body');
    if (!('body' in read)) return;
    expect(read.body).toMatchObject({ firstName: 'Rosa', description: 'Sink\nleaks', website: 'spam', email: '' });
    expect(read.body).not.toHaveProperty('companyId');
  });

  it('says what is missing', () => {
    expect(readPublicRequest({})).toEqual({
      errors: {
        firstName: expect.any(String), lastName: expect.any(String), phone: expect.any(String),
        addressLine1: expect.any(String), description: expect.any(String),
      },
    });
  });

  it('needs no person for a business, and no phone with an email', () => {
    const { addressLine1, description } = typed;
    expect(readPublicRequest({ businessName: 'Elm Cafe', email: 'a@example.test', addressLine1, description })).toHaveProperty('body');
  });
});

it('reads what a customer asks from their login', () => {
  expect(readOwnRequest({ description: ' Help ', preferredTime: '' })).toEqual({ body: { description: 'Help', preferredTime: '' } });
  expect(readOwnRequest({ description: ' ' })).toHaveProperty('errors');
  // Only those with several places are asked.
  expect(readOwnRequest({ description: 'x', placeId: '' })).toHaveProperty('errors.placeId');
  expect(readOwnRequest({ description: 'x', placeId: 'p' })).toEqual({ body: { description: 'x', preferredTime: '', placeId: 'p' } });
  expect(readOwnRequest({ description: 'x', placeId: ELSEWHERE })).toEqual({ body: { description: 'x', preferredTime: '' } });
});

describe('turning a request into work', () => {
  it("offers a stranger's address as a new place, but not their name", () => {
    expect(newPlaceFrom(request)).toEqual({ addressLine1: '12 Elm St', addressLine2: null, city: 'Salem', state: 'OR', postalCode: '97301' });
    expect(newPlaceFrom({ ...request, fromCustomer: true })).toBeUndefined();
  });

  it('fills in a job', () => {
    expect(jobFrom(request)).toEqual({
      title: 'The sink leaks',
      description: 'The sink leaks\nand the tap drips\n\nPreferred time: Mornings',
      serviceAddress: '12 Elm St, Salem, OR 97301',
    });
    expect(jobFrom({ ...request, addressLine1: null, city: null, state: null, postalCode: null }).serviceAddress).toBeNull();
  });

  it('fills in a quote line on one line, no longer than it may be', () => {
    expect(quoteFrom(request)).toEqual({ title: 'The sink leaks', line: 'The sink leaks and the tap drips' });
    expect(quoteFrom({ ...request, description: 'word '.repeat(300) }).line.length).toBeLessThanOrEqual(500);
  });

  it('cuts a long title between words', () => {
    const { title } = jobFrom({ ...request, description: 'replace the old water heater in the basement and check all of the pipes' });
    expect(title).toBe('replace the old water heater in the basement and check all...');
  });

  it('knows who it is for', () => {
    expect(customerOf(request)).toEqual({ id: 'c', name: 'Rosa D' });
    expect(customerOf({ ...request, customerId: null })).toBeNull();
  });
});

it('keeps the filters in the address', () => {
  expect(requestsHref({})).toBe('/requests');
  expect(requestsHref({ status: 'new', page: 2 })).toBe('/requests?status=new&page=2');
});
