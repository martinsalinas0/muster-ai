'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ConfirmDelete } from '@/components/confirm';
import { Problem, Waiting } from '@/components/gate';
import { Button, Field, FormError, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { calendarHref, loadAll } from '@/lib/calendar';
import { datesText, daysOffPath, jobsDuring, readDaysOffForm, type DaysOff } from '@/lib/days-off';
import { dayFromNow } from '@/lib/invoices';
import { messageFor } from '@/lib/messages';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';

interface Props {
  field: 'employeeId' | 'contractorId';
  personId: string;
  canChange: boolean;
}

/** When this person is away, from today on. Staff see it; owners and admins change it. */
export function PersonDaysOff({ field, personId, canChange }: Props) {
  const { data, error, reload } = useLoad<DaysOff[]>(daysOffPath({ [field]: personId, from: dayFromNow() }), loadAll);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState('');
  const [booked, setBooked] = useState<{ jobs: number; from: string } | null>(null);

  function changed(done: string) {
    setAdding(false);
    setBooked(null);
    setMessage(done);
    reload();
  }

  async function add(dates: { startsOn: string; endsOn: string }) {
    const added = await api.request<DaysOff>('POST', '/days-off', { [field]: personId, ...dates });
    changed('Days off added');
    // Saved already, so a failed check is not worth an error.
    const jobs = await jobsDuring(added).catch(() => 0);
    if (jobs > 0) setBooked({ jobs, from: added.startsOn });
  }

  return (
    <section aria-labelledby="days-off" className="mt-8 max-w-3xl">
      <h2 id="days-off" className="text-2xl">
        Days off
      </h2>
      <p className="text-stone-600">You get a warning before giving them a job on these days.</p>
      <p role="status" className="min-h-6 text-stone-600">
        {message}
      </p>
      {booked && (
        <p role="alert" className="mb-3 rounded-sm border-2 border-orange-700 bg-orange-50 p-4">
          They already have {booked.jobs === 1 ? '1 job' : `${booked.jobs} jobs`} then.{' '}
          <Link href={calendarHref({ view: 'list', date: booked.from, person: personId })} className={linkClass}>
            See it on the calendar
          </Link>
        </p>
      )}
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.length === 0 ? (
        <p className="text-lg text-stone-600">None coming up.</p>
      ) : (
        <ul className="border-t border-stone-300">
          {data.map((off) => (
            <Row key={off.id} off={off} canChange={canChange} onDeleted={() => changed('Days off deleted')} />
          ))}
        </ul>
      )}
      {canChange && (
        <div className="mt-4">
          {adding ? (
            <DaysOffForm onSubmit={add} onCancel={() => setAdding(false)} />
          ) : (
            <Button
              kind="secondary"
              inline
              onClick={() => {
                setMessage('');
                setAdding(true);
              }}
            >
              Add days off
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function Row({ off, canChange, onDeleted }: { off: DaysOff; canChange: boolean; onDeleted: () => void }) {
  const [deleting, setDeleting] = useState(false);
  return (
    <li className="space-y-2 border-b border-stone-300 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="text-lg font-semibold">{datesText(off)}</span>
        {canChange && !deleting && (
          <button
            type="button"
            aria-label={`Delete ${datesText(off)}`}
            className={`cursor-pointer ${linkClass}`}
            onClick={() => setDeleting(true)}
          >
            Delete
          </button>
        )}
      </div>
      {deleting && (
        <ConfirmDelete
          path={`/days-off/${off.id}`}
          question="Delete these days off?"
          consequence="They can be given jobs on these days again."
          confirm="Delete"
          cancel="Keep"
          onCancel={() => setDeleting(false)}
          onDeleted={onDeleted}
        />
      )}
    </li>
  );
}

interface FormProps {
  onSubmit: (dates: { startsOn: string; endsOn: string }) => Promise<void>;
  onCancel: () => void;
}

function DaysOffForm({ onSubmit, onCancel }: FormProps) {
  const form = useForm(async (values) => {
    const read = readDaysOffForm(values);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    await onSubmit(read.dates);
  });
  return (
    <form method="post" aria-label="Add days off" onSubmit={form.onSubmit} className="space-y-4 rounded-sm border-2 border-stone-300 p-4">
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label="First day" name="startsOn" type="date" max="9999-12-31" required error={form.fields.startsOn} />
        <Field
          label="Last day"
          name="endsOn"
          type="date"
          max="9999-12-31"
          hint="Leave empty for a single day."
          error={form.fields.endsOn}
        />
      </div>
      <FormError>{form.message}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button inline pending={form.pending}>
          Save days off
        </Button>
        <Button type="button" kind="secondary" inline disabled={form.pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
