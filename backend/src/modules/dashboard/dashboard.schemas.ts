import { z } from 'zod';

function isTimeZone(name: string): boolean {
  // Offsets such as +05:00 are refused: PostgreSQL reads their sign the other way round.
  if (!/^[A-Za-z]/.test(name)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

export const dashboardSchema = z.strictObject({
  /** Decides when "today" and "this month" begin. */
  timeZone: z.string().max(64).refine(isTimeZone, 'Must be a time zone name, such as America/Chicago').default('UTC'),
});
