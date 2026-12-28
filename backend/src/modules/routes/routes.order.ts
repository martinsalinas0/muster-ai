interface Stop {
  id: string;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
}

const timeOf = ({ scheduledStart, scheduledEnd }: Stop) => (scheduledStart ?? scheduledEnd)?.getTime() ?? 0;

/**
 * Puts the day's jobs, given by time, in the saved order. A job that is not in
 * it goes before the first stop that is later than it.
 */
export function inOrder<T extends Stop>(byTime: readonly T[], saved: readonly string[]): T[] {
  const jobs = new Map(byTime.map((job) => [job.id, job]));
  const stops = saved.flatMap((id) => jobs.get(id) ?? []);
  const known = new Set(saved);
  for (const job of byTime) {
    if (known.has(job.id)) continue;
    const later = stops.findIndex((stop) => timeOf(stop) > timeOf(job));
    stops.splice(later === -1 ? stops.length : later, 0, job);
  }
  return stops;
}
