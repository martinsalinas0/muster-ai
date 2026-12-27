'use client';

import { useEffect, useRef, useState } from 'react';
import { PersonPicker } from '@/components/person-picker';
import { Button, Field, FormError } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { LATEST_TIME, jobValues, lengthBetween, moveEnd, readQuickEdit } from '@/lib/job-form';
import { NO_WARNINGS, bookingOf, findWarnings, hasWarnings } from '@/lib/job-warnings';
import { isOver, type Job } from '@/lib/jobs';
import type { Person } from '@/lib/people';
import { useForm } from '@/lib/use-form';
import { CrewPicker } from '../crew-picker';
import { WarningNotices } from '../clash-notice';

export type QuickEditKind = 'assign' | 'schedule';

interface Props {
  kind: QuickEditKind;
  job: Job;
  onSaved: (job: Job) => void;
  onCancel: () => void;
}

const person = (id: string | null, name: string | null): Person | null => (id ? { id, name: name ?? 'Unknown' } : null);

/** Changes only who does the job, or only when, on the job's own page. */
export function QuickEdit({ kind, job, onSaved, onCancel }: Props) {
  const element = useRef<HTMLFormElement>(null);
  const [warnings, setWarnings] = useState(NO_WARNINGS);
  // The time and people the warnings were about. Changing them checks again.
  const [warnedFor, setWarnedFor] = useState('');

  const form = useForm(async (submitted) => {
    const values = { ...jobValues(job), ...submitted };
    const read = readQuickEdit(submitted, job);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    if (Object.keys(read.body).length === 0) return onCancel();
    const asked = JSON.stringify(bookingOf(values, job.id));
    if (!isOver(job.status) && asked !== warnedFor) {
      const found = await findWarnings(read.body, values, job.id);
      setWarnings(found);
      setWarnedFor(asked);
      if (hasWarnings(found)) return;
    }
    onSaved(await api.request<Job>('PATCH', `/jobs/${job.id}`, read.body));
  });

  useEffect(() => {
    element.current?.querySelector<HTMLElement>('input:not([type=hidden])')?.focus();
  }, []);

  const title = kind === 'assign' ? 'Who does this job?' : 'When is this job?';
  return (
    <form
      ref={element}
      method="post"
      aria-label={title}
      onSubmit={form.onSubmit}
      className="max-w-3xl space-y-4 rounded-sm border-2 border-stone-300 p-4"
    >
      <h2 className="text-2xl">{title}</h2>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {kind === 'assign' ? <People job={job} errors={form.fields} /> : <Times job={job} errors={form.fields} />}
      </div>
      <FormError>{form.message}</FormError>
      <WarningNotices warnings={warnings} />
      <div className="flex flex-wrap gap-3">
        <Button inline pending={form.pending}>
          {hasWarnings(warnings) ? 'Save anyway' : 'Save'}
        </Button>
        <Button type="button" kind="secondary" inline disabled={form.pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

interface FieldsProps {
  job: Job;
  errors: Record<string, string>;
}

function People({ job, errors }: FieldsProps) {
  const [employee, setEmployee] = useState(() => person(job.assignedEmployeeId, job.assignedEmployeeName));
  const [contractor, setContractor] = useState(() => person(job.contractorId, job.contractorName));
  const [crew, setCrew] = useState(job.crew);
  return (
    <>
      <PersonPicker
        label="Employee"
        name="assignedEmployeeId"
        path="/employees"
        value={employee}
        onChange={setEmployee}
        error={errors.assignedEmployeeId}
      />
      <PersonPicker
        label="Contractor"
        name="contractorId"
        path="/contractors"
        value={contractor}
        onChange={setContractor}
        error={errors.contractorId}
      />
      <CrewPicker crew={crew} onChange={setCrew} error={errors.crew} />
    </>
  );
}

function Times({ job, errors }: FieldsProps) {
  const [{ start, end, length }, setTimes] = useState(() => {
    const { scheduledStart, scheduledEnd } = jobValues(job);
    return { start: scheduledStart, end: scheduledEnd, length: lengthBetween(scheduledStart, scheduledEnd) };
  });
  return (
    <>
      <Field
        label="Start"
        name="scheduledStart"
        type="datetime-local"
        max={LATEST_TIME}
        value={start}
        // The job keeps its length when it moves.
        onChange={(e) => setTimes({ start: e.target.value, end: moveEnd(e.target.value, end, length), length })}
        error={errors.scheduledStart}
      />
      <Field
        label="End (optional)"
        name="scheduledEnd"
        type="datetime-local"
        max={LATEST_TIME}
        value={end}
        onChange={(e) => setTimes({ start, end: e.target.value, length: lengthBetween(start, e.target.value) })}
        error={errors.scheduledEnd}
      />
    </>
  );
}
