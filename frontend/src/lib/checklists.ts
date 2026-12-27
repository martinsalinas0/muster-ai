import { api } from './api';
import { loadAll } from './calendar';

/** A saved list of steps. Jobs get a copy, so changing it leaves them alone. */
export interface Checklist {
  id: string;
  name: string;
  items: string[];
}

/** A step on a job. */
export interface Step {
  id: string;
  text: string;
  doneAt: string | null;
  doneByName: string | null;
}

export const MAX_STEPS = 50;
export const MAX_STEP_LENGTH = 300;

/** One step per line. Empty lines are left out. */
const stepsFrom = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

/** Turns the form into an API request, or into messages by field. */
export function readChecklistForm(
  submitted: Record<string, string>,
): { body: { name: string; items: string[] } } | { errors: Record<string, string> } {
  const name = (submitted.name ?? '').trim();
  const items = stepsFrom(submitted.items ?? '');
  const errors: Record<string, string> = {};
  const long = items.findIndex((step) => step.length > MAX_STEP_LENGTH);
  if (!name) errors.name = 'Enter a name';
  if (items.length === 0) errors.items = 'Enter at least one step';
  else if (items.length > MAX_STEPS) errors.items = `Use at most ${MAX_STEPS} steps. There are ${items.length}`;
  else if (long >= 0) errors.items = `Step ${long + 1} is too long. Use at most ${MAX_STEP_LENGTH} characters`;
  return Object.keys(errors).length > 0 ? { errors } : { body: { name, items } };
}

export const loadSteps = (jobId: string) => loadAll<Step>(`/jobs/${jobId}/checklist`);

/** Empty when every step is ticked, or there are none. */
export function untickedText(steps: readonly Pick<Step, 'doneAt'>[]): string {
  const left = steps.filter((step) => step.doneAt === null).length;
  if (left === 0) return '';
  return left === 1 ? '1 step is not ticked' : `${left} steps are not ticked`;
}

export const tickStep = (jobId: string, id: string, isDone: boolean) =>
  api.request<Step>('PATCH', `/jobs/${jobId}/checklist/${id}`, { isDone });
