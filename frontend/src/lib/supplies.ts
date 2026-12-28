import { api } from './api';
import { rangeOf } from './calendar';
import { daysBetween } from './days-off';
import type { Job } from './jobs';

/** Something to buy or bring for a job. */
export interface Supply {
  id: string;
  jobId: string;
  name: string;
  quantity: number;
  /** Null while it is still to get. */
  gotAt: string | null;
  gotByName: string | null;
}

/** The same, with the job it is for. */
export type SupplyOfJob = Supply & Pick<Job, 'scheduledStart' | 'scheduledEnd'> & { jobTitle: string; customerName: string };

export const MAX_QUANTITY = 9999;

export const WHENS = ['week', 'next', 'all', 'undated'] as const;
export type When = (typeof WHENS)[number];
export const whenNames: Record<When, string> = { week: 'This week', next: 'Next week', all: 'All', undated: 'No date' };

export const readWhen = (params: { get(name: string): string | null }): When => {
  const when = params.get('when') as When | null;
  return when && WHENS.includes(when) ? when : 'week';
};
export const whenHref = (when: When) => (when === 'week' ? '/shopping' : `/shopping?when=${when}`);

/** This week also holds late jobs, since they still need their parts. */
export function suppliesPath(when: When, today = new Date(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  const params = new URLSearchParams();
  if (when === 'week' || when === 'next') {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (when === 'next' ? 7 : 0));
    const week = rangeOf('week', day);
    const { from, to } = daysBetween(week.from, week.to);
    if (when === 'next') params.set('from', from);
    params.set('to', to);
    if (timeZone) params.set('timeZone', timeZone);
  }
  if (when === 'undated') params.set('hasDate', 'false');
  return params.size > 0 ? `/supplies?${params}` : '/supplies';
}

export interface ShoppingItem {
  name: string;
  /** How many there are of those in `supplies`. */
  quantity: number;
  supplies: SupplyOfJob[];
}

/** One line for each thing to get, however many jobs need it. Big and small letters count as the same. */
export function shoppingList(supplies: readonly SupplyOfJob[]): { toGet: ShoppingItem[]; got: ShoppingItem[] } {
  const group = (some: SupplyOfJob[]) => {
    const items = new Map<string, ShoppingItem>();
    for (const supply of some) {
      const key = supply.name.trim().replace(/\s+/g, ' ').toLowerCase();
      const item = items.get(key) ?? { name: supply.name, quantity: 0, supplies: [] };
      item.quantity += supply.quantity;
      item.supplies.push(supply);
      items.set(key, item);
    }
    return [...items.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  return { toGet: group(supplies.filter((s) => !s.gotAt)), got: group(supplies.filter((s) => s.gotAt)) };
}

export const quantityText = (quantity: number, name: string) => (quantity === 1 ? name : `${quantity} x ${name}`);

/** Turns the form into an API request, or into messages by field. */
export function readSupplyForm(submitted: Record<string, string>): { body: { name: string; quantity: number } } | { errors: Record<string, string> } {
  const name = (submitted.name ?? '').trim();
  const typed = (submitted.quantity ?? '').trim() || '1';
  const quantity = /^\d{1,4}$/.test(typed) ? Number(typed) : 0;
  const errors: Record<string, string> = {};
  if (!name) errors.name = 'Enter what to get';
  if (quantity < 1) errors.quantity = `Enter a whole number up to ${MAX_QUANTITY}`;
  return Object.keys(errors).length > 0 ? { errors } : { body: { name, quantity } };
}

export const setGot = (supplies: readonly Supply[], isGot: boolean) =>
  api.request('PUT', '/supplies/got', { ids: supplies.map(({ id }) => id), isGot });
