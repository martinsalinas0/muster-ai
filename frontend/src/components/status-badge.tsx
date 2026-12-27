import { statusNames, type JobStatus } from '@/lib/jobs';

export const statusColors: Record<JobStatus, string> = {
  new: 'bg-orange-100 text-orange-900',
  scheduled: 'bg-sky-100 text-sky-900',
  in_progress: 'bg-charcoal text-white',
  completed: 'bg-green-100 text-green-900',
  cancelled: 'bg-stone-200 text-stone-700',
};

export function StatusBadge({ status }: { status: JobStatus }) {
  return (
    <span className={`inline-block rounded-sm px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${statusColors[status]}`}>
      {statusNames[status]}
    </span>
  );
}
