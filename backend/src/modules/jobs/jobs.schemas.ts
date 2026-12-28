import { z } from 'zod';
import { MAX_JOB_ADDRESS } from '../../lib/addresses.ts';
import { paginationShape } from '../../lib/pagination.ts';
import { photoIdsSchema } from '../photos/photos.schemas.ts';
import { nonEmpty, optionalText, requiredName, timeZoneQuery } from '../../lib/validation.ts';
import { JOB_VIEWS } from './jobs.views.ts';

export const JOB_STATUSES = ['new', 'scheduled', 'in_progress', 'completed', 'cancelled'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const SCHEDULE_ERROR = 'scheduledEnd must not be before scheduledStart';

const statusSchema = z.enum(JOB_STATUSES);
const reference = z.uuid('Invalid id');
const timestamp = z.iso
  .datetime({ offset: true, error: 'Must be an ISO 8601 date and time with a timezone' })
  .transform((s) => new Date(s));

/** How often a job comes back. The time zone keeps 9:00 at 9:00 when the clocks change. */
const repeat = z.strictObject({
  every: z.number().int().min(1).max(52),
  unit: z.enum(['week', 'month', 'year']),
  timeZone: timeZoneQuery,
});

export const MAX_CREW = 20;

const crewMember = z.strictObject({ kind: z.enum(['employee', 'contractor']), id: reference });

const optionalFields = {
  /** Everyone else on the job. Replaces the whole list. */
  crew: z
    .array(crewMember)
    .max(MAX_CREW)
    .refine((crew) => new Set(crew.map(({ id }) => id)).size === crew.length, 'Nobody can be on the job twice')
    .optional(),
  repeat: repeat.nullable().optional(),
  contractorId: reference.nullable().optional(),
  assignedEmployeeId: reference.nullable().optional(),
  description: optionalText(5000),
  status: statusSchema.optional(),
  scheduledStart: timestamp.nullable().optional(),
  scheduledEnd: timestamp.nullable().optional(),
  /** One of the customer's places. Without a serviceAddress, the job gets its address. */
  placeId: reference.nullable().optional(),
  /** The customer's earlier job that this one puts right. */
  callbackOfId: reference.nullable().optional(),
  serviceAddress: optionalText(MAX_JOB_ADDRESS),
  // The column is a 32-bit integer.
  amountCents: z.number().int().min(0).max(2_147_483_647).nullable().optional(),
};

export const REPEAT_ERROR = 'A job that repeats needs a scheduledStart';

/** True unless both dates are set and the end is before the start. */
export const isValidSchedule = (start: Date | null | undefined, end: Date | null | undefined): boolean =>
  !start || !end || end.getTime() >= start.getTime();

export const createJobSchema = z
  .strictObject({
    customerId: reference,
    title: requiredName,
    ...optionalFields,
    /** Photos of the customer's profile to show the people on the job. Owners and admins only. */
    profilePhotoIds: photoIdsSchema.optional(),
    /** A saved checklist to copy onto the job. */
    checklistId: reference.optional(),
    /** The work request this job answers. Owners and admins only. */
    workRequestId: reference.optional(),
  })
  .refine((j) => isValidSchedule(j.scheduledStart, j.scheduledEnd), { error: SCHEDULE_ERROR, path: ['scheduledEnd'] })
  .refine((j) => !j.repeat || j.scheduledStart, { error: REPEAT_ERROR, path: ['scheduledStart'] });

// The schedule is checked in the service, against the stored dates.
export const updateJobSchema = z
  .strictObject({ customerId: reference.optional(), title: requiredName.optional(), ...optionalFields })
  .refine(nonEmpty, 'At least one field is required');

/** The only change a contractor may make to a job. */
export const updateJobStatusSchema = z.strictObject({ status: statusSchema });

/** Emails the customer the visit time, or that someone is on the way. */
export const emailCustomerSchema = z.strictObject({
  kind: z.enum(['visit', 'on_the_way']),
  // Required, so an email never gives a time in the wrong zone.
  timeZone: timeZoneQuery.unwrap(),
});

export const listJobsSchema = z.strictObject({
  ...paginationShape,
  /** Jobs scheduled at any time from the first moment until just before the second. */
  scheduledFrom: timestamp.optional(),
  scheduledTo: timestamp.optional(),
  /** Jobs scheduled at any time on this day, which begins in the time zone. */
  day: z.iso.date('Must be a date such as 2027-01-31').optional(),
  search: z.string().trim().min(1).max(200).optional(),
  status: statusSchema.optional(),
  customerId: reference.optional(),
  contractorId: reference.optional(),
  assignedEmployeeId: reference.optional(),
  placeId: reference.optional(),
  /** The return visits for one job. Staff only. */
  callbackOfId: reference.optional(),
  /** The jobs done on one piece of equipment. */
  equipmentId: reference.optional(),
  /** A list the dashboard counts, such as late jobs. Days and months begin in the time zone. */
  view: z.enum(JOB_VIEWS).optional(),
  timeZone: timeZoneQuery,
});

export type CrewMember = z.output<typeof crewMember>;
export type Repeat = z.output<typeof repeat>;
export type CreateJobInput = z.output<typeof createJobSchema>;
export type UpdateJobInput = z.output<typeof updateJobSchema>;
export type EmailCustomerInput = z.output<typeof emailCustomerSchema>;
export const listHistorySchema = z.strictObject(paginationShape);
export type ListHistoryInput = z.output<typeof listHistorySchema>;

export type ListJobsInput = z.output<typeof listJobsSchema>;
