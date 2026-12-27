'use client';

import { useState } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { Button, Field, FormError, Select, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { loadAll } from '@/lib/calendar';
import { MAX_STEP_LENGTH, tickStep, type Checklist, type Step } from '@/lib/checklists';
import { formatTime } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';

/** The steps of a job. Everyone working on it ticks them; only staff add or remove them. */
export function JobChecklist({ jobId, canChange }: { jobId: string; canChange?: boolean }) {
  const path = `/jobs/${jobId}/checklist`;
  const { data, error, reload } = useLoad<Step[]>(path, loadAll);
  // What was just ticked or unticked, until the list is loaded again.
  const [ticked, setTicked] = useState<Record<string, Step>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (!canChange && data?.length === 0) return null;
  const steps = data?.map((step) => ticked[step.id] ?? step);

  async function run(id: string, work: () => Promise<void>) {
    setBusy(id);
    setProblem(null);
    try {
      await work();
    } catch (err) {
      setProblem(messageFor(err));
      // Someone else may have changed the list.
      if (err instanceof ApiError && err.status === 404) reload();
    } finally {
      setBusy(null);
    }
  }

  const tick = (step: Step) =>
    run(step.id, async () => {
      const saved = await tickStep(jobId, step.id, step.doneAt === null);
      setTicked((all) => ({ ...all, [step.id]: saved }));
    });

  const remove = (step: Step) =>
    run(step.id, async () => {
      await api.request('DELETE', `${path}/${step.id}`);
      reload();
    });

  return (
    <section aria-labelledby="checklist" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="checklist" className="text-2xl">
          Checklist
        </h2>
        {steps && steps.length > 0 && (
          <p role="status" className="text-stone-600">
            {steps.filter((step) => step.doneAt).length} of {steps.length} done
          </p>
        )}
      </div>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !steps ? (
        <Waiting />
      ) : steps.length === 0 ? (
        <p className="mt-2 text-lg text-stone-600">No steps yet.</p>
      ) : (
        <ul className="mt-3 border-t border-stone-300">
          {steps.map((step) => (
            <li key={step.id} className="flex items-start gap-3 border-b border-stone-300">
              <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 py-3">
                <input
                  type="checkbox"
                  checked={busy === step.id ? step.doneAt === null : step.doneAt !== null}
                  disabled={busy !== null}
                  onChange={() => tick(step)}
                  className="mt-0.5 size-6 shrink-0 cursor-pointer accent-charcoal focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700"
                />
                <span className="min-w-0 break-words">
                  <span className="block text-lg">{step.text}</span>
                  {step.doneAt && (
                    <span className="block text-sm text-stone-600">
                      {step.doneByName}, {formatTime(step.doneAt)}
                    </span>
                  )}
                </span>
              </label>
              {canChange && (
                <button
                  type="button"
                  aria-label={`Remove ${step.text}`}
                  disabled={busy !== null}
                  onClick={() => remove(step)}
                  className={`shrink-0 cursor-pointer py-3 ${linkClass}`}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <FormError>{problem}</FormError>
      {canChange && steps && <AddSteps path={path} onAdded={reload} />}
    </section>
  );
}

function AddSteps({ path, onAdded }: { path: string; onAdded: () => void }) {
  const lists = useLoad<Checklist[]>('/checklists', loadAll).data ?? [];
  const [added, setAdded] = useState(0);
  const add = async (body: object) => {
    await api.request('POST', path, body);
    setAdded((n) => n + 1);
    onAdded();
  };
  const one = useForm(async ({ text = '' }) => {
    if (!text.trim()) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', { text: 'Enter a step' });
    await add({ text });
  });
  const saved = useForm(async ({ checklistId = '' }) => {
    if (checklistId) await add({ checklistId });
  });
  const row = 'grid items-start gap-3 sm:grid-cols-[1fr_auto]';
  return (
    <div className="mt-5 grid gap-5">
      {/* A new form each time, so it starts empty. */}
      <form key={`step ${added}`} method="post" onSubmit={one.onSubmit} className={row}>
        <Field label="Add a step" name="text" maxLength={MAX_STEP_LENGTH} autoComplete="off" error={one.fields.text} />
        <div className="sm:pt-7.5">
          <Button kind="secondary" pending={one.pending}>
            Add step
          </Button>
        </div>
      </form>
      {lists.length > 0 && (
        <form key={`list ${added}`} method="post" onSubmit={saved.onSubmit} className={row}>
          <Select label="Add a saved checklist" name="checklistId" required defaultValue="">
            <option value="">Choose one</option>
            {lists.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
          <div className="sm:pt-7.5">
            <Button kind="secondary" pending={saved.pending}>
              Add checklist
            </Button>
          </div>
        </form>
      )}
      <FormError>{one.fields.text ? null : (one.message ?? saved.message)}</FormError>
    </div>
  );
}
