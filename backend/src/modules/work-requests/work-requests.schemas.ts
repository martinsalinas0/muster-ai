import { z } from 'zod';
import { checkNamed, personOrBusiness } from '../../lib/names.ts';
import { paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, optionalEmail, optionalText } from '../../lib/validation.ts';

export const WORK_REQUEST_STATUSES = ['new', 'accepted', 'declined'] as const;
export type WorkRequestStatus = (typeof WORK_REQUEST_STATUSES)[number];

const reference = z.uuid('Invalid id');

const work = {
  description: z.string().trim().min(1, 'Required').max(2000),
  preferredTime: optionalText(200),
};

/** From a customer who is logged in: how to reach them is already known. */
export const createWorkRequestSchema = z.strictObject({
  ...work,
  /** Which of their places it is about. */
  placeId: reference.optional(),
});

/** From the public link. */
export const publicWorkRequestSchema = z
  .strictObject({
    code: z.string().min(1).max(100),
    ...personOrBusiness,
    email: optionalEmail,
    phone: optionalText(50),
    addressLine1: z.string().trim().min(1, 'Required').max(200),
    addressLine2: optionalText(200),
    city: optionalText(100),
    state: optionalText(100),
    postalCode: optionalText(20),
    ...work,
    /** Hidden on the page, so only a program fills it in. */
    website: z.string().max(1000).optional(),
  })
  .superRefine(checkNamed)
  .refine((r) => r.email || r.phone, { error: 'Enter a phone number or an email', path: ['phone'] });

export const requestCodeSchema = z.strictObject({ code: z.string().min(1).max(100) });

export const updateWorkRequestSchema = z.strictObject({ status: z.enum(['new', 'declined']) });

/** Says who a request is from: an existing customer, or a new one with the details they typed. */
export const setCustomerSchema = z.union([
  z.strictObject({ customerId: reference }),
  z.strictObject({ create: z.literal(true) }),
]);

export const updateLinkSchema = z
  .strictObject({ isOn: z.boolean().optional(), replace: z.literal(true).optional() })
  .refine(nonEmpty, 'At least one field is required');

export const listWorkRequestsSchema = z.strictObject({
  ...paginationShape,
  status: z.enum(WORK_REQUEST_STATUSES).optional(),
});

export type CreateWorkRequestInput = z.output<typeof createWorkRequestSchema>;
export type PublicWorkRequestInput = z.output<typeof publicWorkRequestSchema>;
export type SetCustomerInput = z.output<typeof setCustomerSchema>;
export type UpdateLinkInput = z.output<typeof updateLinkSchema>;
export type ListWorkRequestsInput = z.output<typeof listWorkRequestsSchema>;
