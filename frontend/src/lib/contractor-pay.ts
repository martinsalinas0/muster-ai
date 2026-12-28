import { api } from './api';
import type { Range } from './exports';
import type { JobStatus } from './jobs';

/** A contractor's own pay for a job. The job's id is null once they are off the job. */
export interface OwnPay {
  id: string;
  jobId: string | null;
  jobTitle: string;
  jobStatus: JobStatus;
  completedAt: string | null;
  amountCents: number;
  paidOn: string | null;
}

/** The same as owners and admins see it. */
export interface Pay extends OwnPay {
  jobId: string;
  contractorId: string;
  contractorName: string;
  customerName: string;
  description: string | null;
}

export const PAY_STATES = ['owed', 'upcoming', 'paid'] as const;
export type PayState = (typeof PAY_STATES)[number];
export const payStateNames: Record<PayState, string> = { owed: 'To pay', upcoming: 'Job not done', paid: 'Paid' };
/** The same in the contractor's own words. */
export const ownPayStateNames: Record<PayState, string> = { ...payStateNames, owed: 'Owed to you' };

export const readPayState = (params: { get(name: string): string | null }): PayState => {
  const state = params.get('state') as PayState | null;
  return state && PAY_STATES.includes(state) ? state : 'owed';
};

/** The page of one state, perhaps for one contractor. */
export function payHref(base: string, state: PayState, contractorId?: string | null): string {
  const params = new URLSearchParams();
  if (state !== 'owed') params.set('state', state);
  if (contractorId) params.set('contractor', contractorId);
  return params.size > 0 ? `${base}?${params}` : base;
}

/** The address in the API. Only what was paid goes by dates. */
export function payPath(base: '/contractor-pay' | '/my/pay', state: PayState, range: Range, contractorId?: string | null): string {
  const params = new URLSearchParams({ state, ...(state === 'paid' && { ...range }), ...(contractorId && { contractorId }) });
  return `${base}?${params}`;
}

export const totalOf = (pay: readonly Pick<OwnPay, 'amountCents'>[]) => pay.reduce((sum, { amountCents }) => sum + amountCents, 0);

/** One group for each contractor, by name. */
export function byContractor(pay: readonly Pay[]): { id: string; name: string; pay: Pay[] }[] {
  const groups = new Map<string, { id: string; name: string; pay: Pay[] }>();
  for (const each of pay) {
    const group = groups.get(each.contractorId) ?? { id: each.contractorId, name: each.contractorName, pay: [] };
    group.pay.push(each);
    groups.set(each.contractorId, group);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// The most the API takes at once.
const MAX_IDS = 500;

export async function setPaid(ids: readonly string[], paidOn: string | null): Promise<void> {
  for (let i = 0; i < ids.length; i += MAX_IDS) {
    await api.request('PUT', '/contractor-pay/paid', { ids: ids.slice(i, i + MAX_IDS), paidOn });
  }
}
