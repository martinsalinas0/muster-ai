import { dateText, parseDate } from './calendar';
import { isOver, type SharedJob } from './jobs';
import type { Person } from './people';

/** One person's jobs on one day, in the order they are driven. */
export interface DayRoute {
  day: string;
  /** Whether someone changed the order, which is otherwise by time. */
  isReordered: boolean;
  stops: SharedJob[];
}

export interface RouteFilters {
  /** Like 2027-01-31. */
  date: string;
  /** Such as "employee:<id>", or empty when nobody is chosen. */
  person: string;
}

const PERSON = /^(employee|contractor):([0-9a-f-]{36})$/;

/** Reads the filters from a page address, ignoring anything that makes no sense. */
export function readRouteFilters(params: { get(name: string): string | null }, today = new Date()): RouteFilters {
  const date = params.get('date');
  const person = params.get('person') ?? '';
  return { date: parseDate(date) ? date! : dateText(today), person: PERSON.test(person) ? person : '' };
}

export function routeHref({ date, person }: RouteFilters, today = new Date()): string {
  const params = new URLSearchParams();
  if (person) params.set('person', person);
  if (date && date !== dateText(today)) params.set('date', date);
  return params.size > 0 ? `/route?${params}` : '/route';
}

/** The next or the previous day. */
export function otherDay(date: string, by: 1 | -1): string {
  const day = parseDate(date)!;
  day.setDate(day.getDate() + by);
  return dateText(day);
}

/** Whose route and which day, as the API wants it. Contractors get their own without naming anyone. */
export function routeQuery({ date, person }: RouteFilters, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const [, kind, id] = PERSON.exec(person) ?? [];
  return { day: date, ...(timeZone && { timeZone }), ...(kind && { [`${kind}Id`]: id! }) };
}

/** An employee starts with their own route. */
export const ownPerson = (employees: readonly Person[], userId: string) => {
  const own = employees.find((person) => person.userId === userId);
  return own ? `employee:${own.id}` : '';
};

/** The stops with one of them moved up (-1) or down (1). */
export function moved<T>(stops: readonly T[], index: number, by: 1 | -1): T[] {
  const to = index + by;
  if (to < 0 || to >= stops.length) return [...stops];
  const result = [...stops];
  [result[index], result[to]] = [result[to]!, result[index]!];
  return result;
}

/** The addresses still to drive to. */
export const addressesLeft = (stops: readonly SharedJob[]) =>
  stops.filter(({ status }) => !isOver(status)).flatMap(({ serviceAddress }) => (serviceAddress?.trim() ? [serviceAddress] : []));
