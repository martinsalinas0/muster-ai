import { z } from 'zod';
import { personName } from '../../lib/names.ts';
import { paginationShape } from '../../lib/pagination.ts';
import { optionalText, requiredName } from '../../lib/validation.ts';
import { emailSchema } from '../auth/auth.schemas.ts';

export const COMPANY_REQUEST_STATUSES = ['new', 'invited', 'joined', 'declined'] as const;
export type CompanyRequestStatus = (typeof COMPANY_REQUEST_STATUSES)[number];

/** About how many people work there. */
export const TEAM_SIZES = ['1', '2-5', '6-20', '21-50', '51+'] as const;
export type TeamSize = (typeof TEAM_SIZES)[number];

/** The plans on the pricing page. Only a wish: nothing is charged or limited by it. */
export const PLANS = ['personal', 'pro', 'enterprise'] as const;
export type Plan = (typeof PLANS)[number];

/** The public form. */
export const accessRequestSchema = z.strictObject({
  ...personName,
  companyName: requiredName,
  email: emailSchema,
  phone: optionalText(50),
  trade: optionalText(100),
  teamSize: z.enum(TEAM_SIZES).nullable().optional(),
  plan: z.enum(PLANS).nullable().optional(),
  message: optionalText(2000),
  /** Hidden on the page, so only a program fills it in. */
  website: z.string().max(1000).optional(),
});

export const inviteCompanySchema = z.strictObject({ email: emailSchema });

/** Declines it, or puts it back. Either one stops a link that was sent. */
export const updateCompanyRequestSchema = z.strictObject({ status: z.enum(['new', 'declined']) });

export const listCompanyRequestsSchema = z.strictObject({
  ...paginationShape,
  status: z.enum(COMPANY_REQUEST_STATUSES).optional(),
});

export type AccessRequestInput = z.output<typeof accessRequestSchema>;
export type ListCompanyRequestsInput = z.output<typeof listCompanyRequestsSchema>;
