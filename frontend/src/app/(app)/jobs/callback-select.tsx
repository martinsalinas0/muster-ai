'use client';

import { Select } from '@/components/ui';
import { formatDay, type Job, type Page } from '@/lib/jobs';
import { useLoad } from '@/lib/use-load';

interface Props {
  customerId: string;
  /** The job being edited, which cannot be its own callback. */
  jobId?: string;
  /** The first job, when one is chosen already. It may be older than the list goes back. */
  chosen: { id: string; title: string } | null;
  onChange: (chosen: { id: string; title: string } | null) => void;
  error?: string;
}

/** Says that a job is a return visit to put one of the customer's earlier jobs right. */
export function CallbackSelect({ customerId, jobId, chosen, onChange, error }: Props) {
  const { data } = useLoad<Page<Job>>(`/jobs?customerId=${customerId}&pageSize=100`);
  // A callback goes back to the first job, never to another callback.
  const jobs = (data?.items ?? []).filter((job) => job.id !== jobId && !job.callbackOfId && job.status !== 'cancelled');
  const choices = [
    ...(chosen && !jobs.some(({ id }) => id === chosen.id) ? [{ id: chosen.id, label: chosen.title, title: chosen.title }] : []),
    ...jobs.map(({ id, title, completedAt, scheduledStart }) => {
      const day = completedAt ?? scheduledStart;
      return { id, title, label: day ? `${title}, ${formatDay(day)}` : title };
    }),
  ];
  return (
    <>
      {/* Holds the choice, so that saving before the list has loaded changes nothing. */}
      <input type="hidden" name="callbackOfId" value={chosen?.id ?? ''} />
      {choices.length > 0 && (
        <Select
          label="Callback for"
          name="callbackChoice"
          value={chosen?.id ?? ''}
          onChange={(e) => onChange(choices.find(({ id }) => id === e.target.value) ?? null)}
          hint="Choose the earlier job if this visit is to put that work right. The customer and contractor are not told."
          error={error}
        >
          <option value="">Not a callback</option>
          {choices.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
      )}
    </>
  );
}
