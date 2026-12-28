'use client';

import { useEffect, useRef, useState } from 'react';
import { AddPhotos } from '@/components/add-photos';
import { Problem } from '@/components/gate';
import { Button, FormError, TextArea, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { loadAll } from '@/lib/calendar';
import { MAX_PROBLEM_LENGTH, sortProblems, type JobProblem } from '@/lib/job-problems';
import { formatTime } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';

interface Props {
  jobId: string;
  /** Staff mark problems as sorted. A contractor sees only what they reported. */
  canResolve?: boolean;
  /** A photo was added, which the job's photos do not show yet. */
  onPhoto: () => void;
}

/** What went wrong on a job, and a form to tell the office. */
export function JobProblems({ jobId, canResolve, onPhoto }: Props) {
  const path = `/jobs/${jobId}/problems`;
  const { data, error, reload } = useLoad<JobProblem[]>(path, loadAll);
  const [step, setStep] = useState<'closed' | 'writing' | 'sent'>('closed');
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  const { open, sorted } = sortProblems(data ?? []);

  async function resolve(id: string, resolved: boolean) {
    setBusy(id);
    setFailed(null);
    try {
      await api.request('PATCH', `${path}/${id}`, { resolved });
    } catch (err) {
      setFailed(messageFor(err));
    } finally {
      setBusy(null);
      reload();
    }
  }

  return (
    <section aria-label="Problems" className="mt-5 max-w-3xl space-y-4">
      {open.length > 0 && (
        <div className="rounded-sm border-2 border-brand bg-orange-50 p-4">
          <h2 className="text-2xl">{open.length === 1 ? 'Problem' : 'Problems'}</h2>
          <ul className="divide-y divide-orange-200">
            {open.map((problem) => (
              <li key={problem.id} className="space-y-2 py-3 last:pb-0">
                <Report problem={problem} />
                {canResolve && (
                  <Button type="button" kind="secondary" inline disabled={busy !== null} onClick={() => resolve(problem.id, true)}>
                    {busy === problem.id ? 'Saving...' : 'Mark as sorted'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <FormError>{failed}</FormError>
      {step === 'closed' && (
        <Button type="button" kind="secondary" inline onClick={() => setStep('writing')}>
          Report a problem
        </Button>
      )}
      {step === 'writing' && (
        <ReportForm
          path={path}
          onCancel={() => setStep('closed')}
          onSent={() => {
            setStep('sent');
            reload();
          }}
        />
      )}
      {step === 'sent' && (
        <div className="space-y-3 rounded-sm border-2 border-stone-300 p-4">
          <p role="status" className="text-lg font-semibold">
            The office can see it now.
          </p>
          <p className="text-stone-600">A photo helps. The customer will not see it.</p>
          <AddPhotos label="Add a photo" path={`/jobs/${jobId}/photos?visibleToCustomer=false`} onAdded={onPhoto} />
          <Button type="button" kind="secondary" inline onClick={() => setStep('closed')}>
            Done
          </Button>
        </div>
      )}
      {sorted.length > 0 && (
        <details>
          <summary className={`w-fit cursor-pointer ${linkClass}`}>Sorted problems ({sorted.length})</summary>
          <ul className="mt-2 border-t border-stone-300">
            {sorted.map((problem) => (
              <li key={problem.id} className="space-y-1 border-b border-stone-300 py-3">
                <Report problem={problem} />
                <p className="text-stone-600">
                  Sorted by {problem.resolvedByName}, {formatTime(problem.resolvedAt!)}
                </p>
                {canResolve && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => resolve(problem.id, false)}
                    className={`cursor-pointer ${linkClass}`}
                  >
                    Not sorted after all
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const Report = ({ problem }: { problem: JobProblem }) => (
  <>
    <p className="text-lg break-words whitespace-pre-line">{problem.body}</p>
    <p className="break-words text-stone-600">
      {problem.reportedByName}, {formatTime(problem.createdAt)}
    </p>
  </>
);

function ReportForm({ path, onSent, onCancel }: { path: string; onSent: () => void; onCancel: () => void }) {
  const element = useRef<HTMLFormElement>(null);
  const form = useForm(async ({ body = '' }) => {
    if (!body.trim()) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', { body: 'Say what is wrong first' });
    await api.request('POST', path, { body });
    onSent();
  });
  useEffect(() => element.current?.querySelector('textarea')?.focus(), []);

  return (
    <form ref={element} method="post" onSubmit={form.onSubmit} className="space-y-3">
      <TextArea
        label="What is wrong?"
        name="body"
        rows={3}
        maxLength={MAX_PROBLEM_LENGTH}
        required
        error={form.fields.body}
        hint="Goes to the office. The customer will not see it."
      />
      <FormError>{form.message}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button inline pending={form.pending}>
          Tell the office
        </Button>
        <Button type="button" kind="secondary" inline disabled={form.pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
