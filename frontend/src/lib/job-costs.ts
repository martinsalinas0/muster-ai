import { parsePrice } from './job-form';
import type { Page } from './jobs';

export const COST_KINDS = ['part', 'contractor', 'other'] as const;
export type CostKind = (typeof COST_KINDS)[number];

export const costKindNames: Record<CostKind, string> = { part: 'Parts', contractor: 'Contractor', other: 'Other' };

/** What a job cost the company. Only owners and admins get these. */
export interface JobCost {
  id: string;
  kind: CostKind;
  description: string | null;
  amountCents: number;
  /** Who is owed it. Null for a cost that is nobody's pay. */
  contractorId: string | null;
  contractorName: string | null;
  /** The day they were paid. */
  paidOn: string | null;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobCostList extends Page<JobCost> {
  /** Over every page. Without a price there is no profit to work out. */
  totals: { priceCents: number | null; costCents: number; profitCents: number | null };
}

/** Turns the form into an API request. When editing, it holds only what changed, and may be empty. */
export function readCostForm(
  values: Record<string, string>,
  before?: JobCost,
): { body: Record<string, unknown> } | { errors: Record<string, string> } {
  const amount = parsePrice(values.amountCents ?? '');
  if ('error' in amount) return { errors: { amountCents: amount.error } };
  if (!amount.cents) return { errors: { amountCents: 'Enter an amount like 149.99' } };
  const all: Partial<Pick<JobCost, 'description' | 'amountCents' | 'contractorId'>> & { kind: string | undefined } = {
    kind: values.kind,
    description: values.description?.trim() || null,
    amountCents: amount.cents,
    // The API takes the contractor off when it becomes another kind of cost.
    ...(values.kind === 'contractor' && { contractorId: values.contractorId || null }),
  };
  if (!before) return { body: all };
  return { body: Object.fromEntries(Object.entries(all).filter(([name, value]) => value !== before[name as keyof typeof all])) };
}
