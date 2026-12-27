import { z } from 'zod';
import { validationError } from './errors.ts';
import { optionalText } from './validation.ts';

/** The parts of a name. What is shown, `name`, is worked out by the database. */
export interface NameParts {
  firstName: string | null;
  lastName: string | null;
  /** Customers and contractors only. A customer's is the name shown; a contractor's comes second. */
  businessName: string | null;
}

export interface NameRow {
  first_name: string | null;
  last_name: string | null;
  business_name: string | null;
  name: string;
}

export const NAME_COLUMNS = 'first_name, last_name, business_name, name';

export const toName = (r: NameRow): NameParts & { name: string } => ({
  firstName: r.first_name,
  lastName: r.last_name,
  businessName: r.business_name,
  name: r.name,
});

/** The columns an update may set. */
export const UPDATABLE_NAMES = { firstName: 'first_name', lastName: 'last_name', businessName: 'business_name' };

const requiredPart = z.string().trim().min(1, 'Required').max(100);

/** Owners, employees, and contractors: always a person. */
export const personName = { firstName: requiredPart, lastName: requiredPart };

/** Customers: a person, a business, or both. */
export const personOrBusiness = {
  firstName: optionalText(100),
  lastName: optionalText(100),
  businessName: optionalText(200),
};

type SomeParts = { [K in keyof NameParts]?: NameParts[K] | undefined };

const missingParts = (n: SomeParts, mustBePerson = false) =>
  n.businessName && !mustBePerson
    ? []
    : (['firstName', 'lastName'] as const)
        .filter((part) => !n[part])
        .map((part) => ({ path: part, message: mustBePerson ? 'Required' : 'Required without a business name' }));

/** For the schema that creates a customer. */
export function checkNamed(value: SomeParts, ctx: z.RefinementCtx): void {
  for (const { path, message } of missingParts(value)) ctx.addIssue({ code: 'custom', path: [path], message });
}

export const changesName = (input: SomeParts) =>
  input.firstName !== undefined || input.lastName !== undefined || input.businessName !== undefined;

/** Before an update, which may clear a part: refuses one that would leave no proper name. */
export function assertStillNamed(current: NameRow, input: SomeParts, mustBePerson = false): void {
  const { firstName, lastName, businessName } = toName(current);
  const missing = missingParts(
    {
      firstName: input.firstName === undefined ? firstName : input.firstName,
      lastName: input.lastName === undefined ? lastName : input.lastName,
      businessName: input.businessName === undefined ? businessName : input.businessName,
    },
    mustBePerson,
  );
  if (missing.length > 0) throw validationError(missing);
}

/** SQL that a search compares with, so a business is also found by its contact person. */
export const nameSearch = (alias = '') =>
  `concat_ws(' ', ${alias}first_name, ${alias}last_name, ${alias}business_name)`;
