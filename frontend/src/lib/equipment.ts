import type { User } from './api';
import { dayFromNow, formatDate } from './invoices';
import { isStaff } from './roles';

/** Dates look like 2027-01-31. Optional fields are only there for staff, or for staff and contractors. */
export interface Equipment {
  id: string;
  name: string;
  make: string | null;
  model: string | null;
  serialNumber: string | null;
  location: string | null;
  installedOn: string | null;
  warrantyUntil: string | null;
  isActive: boolean;
  customerId?: string;
  customerName?: string;
  /** Staff and the customer: where it is. Null when unknown, or when an employee may not see addresses. */
  placeId?: string | null;
  placeLabel?: string | null;
  notes?: string | null;
  updatedByName?: string;
  updatedAt?: string;
}

/** Contractors only get to the equipment on their own jobs. The API enforces the same rules. */
export const canEditEquipment = (user: User) => isStaff(user) || user.role === 'contractor';

/** Such as "Acme W1". */
export const makeAndModel = ({ make, model }: Pick<Equipment, 'make' | 'model'>) => [make, model].filter(Boolean).join(' ');

/** The warranty counts through its last day. Null when no date is known. */
export function warrantyText({ warrantyUntil }: Pick<Equipment, 'warrantyUntil'>, today = dayFromNow()): string | null {
  if (!warrantyUntil) return null;
  return warrantyUntil >= today ? `Under warranty until ${formatDate(warrantyUntil)}` : `Warranty ended ${formatDate(warrantyUntil)}`;
}

export const EQUIPMENT_FIELDS = [
  { name: 'name', label: 'What is it?', maxLength: 200, hint: 'For example: Water heater.', required: true },
  { name: 'location', label: 'Where is it?', maxLength: 200, hint: 'For example: Garage.' },
  { name: 'make', label: 'Make', maxLength: 200 },
  { name: 'model', label: 'Model', maxLength: 200 },
  { name: 'serialNumber', label: 'Serial number', maxLength: 200 },
] as const;

const TEXTS = ['name', 'location', 'make', 'model', 'serialNumber', 'installedOn', 'warrantyUntil'] as const;

const tidy = (text: string | null | undefined) => (text ?? '').replaceAll('\r\n', '\n').trim();

/**
 * Turns the form into an API request, or into messages by field. When editing,
 * it holds only what changed, and may be empty. Only staff have the last two fields.
 */
export function readEquipmentForm(
  submitted: Record<string, string>,
  staff: boolean,
  before?: Equipment,
): { body: Record<string, unknown> } | { errors: Record<string, string> } {
  const name = tidy(submitted.name);
  const [from, until] = [tidy(submitted.installedOn), tidy(submitted.warrantyUntil)];
  const errors: Record<string, string> = {};
  if (!name) errors.name = 'Say what it is';
  if (from && until && until < from) errors.warrantyUntil = 'This is before the install date';
  if (Object.keys(errors).length > 0) return { errors };

  const body: Record<string, unknown> = {};
  for (const field of staff ? ([...TEXTS, 'notes'] as const) : TEXTS) {
    const value = tidy(submitted[field]);
    if (!before || value !== tidy(before[field])) body[field] = value || null;
  }
  // Without a place, new equipment goes to the customer's main one.
  const placeId = submitted.placeId;
  if (staff && placeId !== undefined && (before ? placeId !== (before.placeId ?? '') : placeId !== '')) body.placeId = placeId || null;
  // A checkbox is only in the form data when ticked.
  const isActive = submitted.isActive !== undefined;
  if (staff && before && isActive !== before.isActive) body.isActive = isActive;
  return { body };
}
