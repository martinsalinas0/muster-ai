/** Lists of jobs that go by more than their status. The dashboard counts the same ones. */
export const JOB_VIEWS = ['today', 'late', 'unassigned', 'needs_attention', 'problems', 'open', 'completed_this_month'] as const;
export type JobView = (typeof JOB_VIEWS)[number];

/** The SQL of each view, for a jobs table and the parameter that holds the time zone. */
export function jobViews(jobs: string, timeZone: string): Record<JobView, string> {
  const zone = `${timeZone}::text`;
  const start = (unit: 'day' | 'month') => `date_trunc('${unit}', now() AT TIME ZONE ${zone})`;
  const today = `(${start('day')} AT TIME ZONE ${zone})`;
  const tomorrow = `((${start('day')} + interval '1 day') AT TIME ZONE ${zone})`;
  const lastDay = `COALESCE(${jobs}.scheduled_end, ${jobs}.scheduled_start)`;
  const open = `${jobs}.status IN ('new', 'scheduled', 'in_progress')`;
  const late = `(${open} AND COALESCE(${lastDay} < ${today}, false))`;
  const unassigned = `(${open} AND ${jobs}.assigned_employee_id IS NULL AND ${jobs}.contractor_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM job_crew crew WHERE crew.company_id = ${jobs}.company_id AND crew.job_id = ${jobs}.id))`;
  return {
    today: `(${jobs}.status <> 'cancelled' AND COALESCE(${jobs}.scheduled_start, ${jobs}.scheduled_end) < ${tomorrow} AND ${lastDay} >= ${today})`,
    late,
    unassigned,
    needs_attention: `(${late} OR ${unassigned})`,
    problems: `EXISTS (SELECT 1 FROM job_problems problem
      WHERE problem.company_id = ${jobs}.company_id AND problem.job_id = ${jobs}.id AND problem.resolved_at IS NULL)`,
    open: `(${open})`,
    completed_this_month: `(${jobs}.status = 'completed' AND ${jobs}.completed_at >= ${start('month')} AT TIME ZONE ${zone}
      AND ${jobs}.completed_at < (${start('month')} + interval '1 month') AT TIME ZONE ${zone})`,
  };
}
