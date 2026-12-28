'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PersonPicker } from '@/components/person-picker';
import { PlacePicker } from '@/components/place-picker';
import { ProfilePhotoChoice } from '@/components/photo-choice';
import { Button, Checkbox, Field, FormError, Select, TextArea, buttonClass, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { calendarHref, type Slot } from '@/lib/calendar';
import { loadSteps, untickedText } from '@/lib/checklists';
import { LATEST_TIME, callbackValues, jobValues, readJobForm, repeatChoices, type JobBody } from '@/lib/job-form';
import { NO_WARNINGS, bookingOf, findWarnings, hasWarnings } from '@/lib/job-warnings';
import { JOB_STATUSES, isOver, statusNames, type Job, type JobStatus } from '@/lib/jobs';
import { canAdd, type Person } from '@/lib/people';
import { isManager } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/use-form';
import { emailCustomer, emailProblem } from '@/lib/visits';
import { customerOf, jobFrom, newPlaceFrom, type WorkRequest } from '@/lib/work-requests';
import { CallbackSelect } from './callback-select';
import { AddCustomer } from './add-customer';
import { ChecklistSelect } from './checklist-select';
import { CrewPicker } from './crew-picker';
import { WarningNotices } from './clash-notice';

const person = (id?: string | null, name?: string | null): Person | null => (id ? { id, name: name ?? 'Unknown' } : null);

const affectsPeople = (body: JobBody) =>
  ['scheduledStart', 'scheduledEnd', 'assignedEmployeeId', 'contractorId', 'crew', 'status'].some((name) => name in body);

interface Props {
  job?: Job;
  slot?: Slot | null;
  request?: WorkRequest;
  /** Who a new job is for, when it was started from their page. */
  startCustomer?: Person;
  startPlaceId?: string;
  /** The job to put right, for a new callback. */
  callbackFor?: Job;
}

/** Creates a job, perhaps at a time picked on the calendar or from a work request, or edits the given one. */
export function JobForm({ job, slot, request, startCustomer, startPlaceId = '', callbackFor }: Props) {
  const router = useRouter();
  const { state } = useSession();
  const element = useRef<HTMLFormElement>(null);
  const [initial] = useState(() => {
    const asked = request && jobFrom(request);
    return {
      ...jobValues(job),
      ...(slot && { ...slot, status: 'scheduled' }),
      ...(asked && { title: asked.title, description: asked.description ?? '', serviceAddress: asked.serviceAddress ?? '' }),
      ...(callbackFor && callbackValues(callbackFor)),
      placeId: job?.placeId ?? callbackFor?.placeId ?? request?.placeId ?? startPlaceId,
    };
  });
  const [customer, setCustomer] = useState(() => (request ? customerOf(request) : (startCustomer ?? person((job ?? callbackFor)?.customerId, (job ?? callbackFor)?.customerName))));
  const [employee, setEmployee] = useState(() => person(job?.assignedEmployeeId, job?.assignedEmployeeName));
  const [contractor, setContractor] = useState(() => person(job?.contractorId, job?.contractorName));
  const [crew, setCrew] = useState(job?.crew ?? []);
  const [address, setAddress] = useState(initial.serviceAddress);
  const [placeId, setPlaceId] = useState(initial.placeId);
  const [callback, setCallback] = useState(() => {
    if (callbackFor) return { id: callbackFor.id, title: callbackFor.title };
    return job?.callbackOfId ? { id: job.callbackOfId, title: job.callbackOfTitle ?? 'Unknown' } : null;
  });
  // Whether the place still has to be guessed. A job being edited has said where it is.
  const [guessPlace, setGuessPlace] = useState(!job && !callbackFor);
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  // Stays true while the next page opens, so a job is not created twice.
  const [saved, setSaved] = useState(false);
  const [times, setTimes] = useState({ start: initial.scheduledStart, end: initial.scheduledEnd });
  const [warnings, setWarnings] = useState(NO_WARNINGS);
  // The times and people the warning was about. Changing them checks again.
  const [warnedFor, setWarnedFor] = useState('');
  const [unticked, setUnticked] = useState('');
  const [notEmailed, setNotEmailed] = useState<{ id: string; why: string } | null>(null);

  const form = useForm(async (values) => {
    if (saved) return;
    const read = readJobForm(values, job);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    const status = (values.status ?? 'new') as JobStatus;
    const asked = JSON.stringify(bookingOf(values, job?.id));
    if (affectsPeople(read.body) && !isOver(status) && asked !== warnedFor) {
      const found = await findWarnings(read.body, values, job?.id);
      setWarnings(found);
      setWarnedFor(asked);
      if (hasWarnings(found)) return;
    }
    if (job && status === 'completed' && job.status !== 'completed' && !unticked) {
      const left = untickedText(await loadSteps(job.id));
      setUnticked(left);
      if (left) return;
    }
    let id = job?.id;
    if (!job) {
      const created = await api.request<Job>('POST', '/jobs', {
        ...read.body,
        ...(photoIds.length > 0 && { profilePhotoIds: photoIds }),
        ...(values.checklistId && { checklistId: values.checklistId }),
        ...(request && { workRequestId: request.id }),
      });
      id = created.id;
    } else if (Object.keys(read.body).length > 0) await api.request('PATCH', `/jobs/${job.id}`, read.body);
    setSaved(true);
    if (id && values.emailCustomer !== undefined && !isOver(status)) {
      try {
        await emailCustomer(id, 'visit');
      } catch (err) {
        // The job is saved, so the form must not be sent again.
        setNotEmailed({ id, why: emailProblem(err) });
        return;
      }
    }
    router.replace(`/jobs/${id}`);
  });

  useEffect(() => {
    if (!form.pending) element.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [form.pending]);

  const timeChanged = !job || times.start !== initial.scheduledStart || times.end !== initial.scheduledEnd;
  const canEmail = timeChanged && times.start !== '' && new Date(times.end || times.start) > new Date();

  function changeCustomer(next: Person | null) {
    setCustomer(next);
    setPhotoIds([]);
    if (next?.id === customer?.id) return;
    setCallback(null);
    // The old customer's place goes, with its address.
    if (placeId) setAddress('');
    setPlaceId('');
    setGuessPlace(true);
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">{job ? 'Edit job' : callbackFor ? 'New callback' : 'New job'}</h1>
      <p className="mt-2 mb-6 text-stone-600">Only the title and the customer are required.</p>
      <form ref={element} method="post" onSubmit={form.onSubmit} className="space-y-5">
        <Field
          label="Title"
          name="title"
          defaultValue={initial.title}
          maxLength={200}
          required
          autoComplete="off"
          error={form.fields.title}
        />
        <div>
          <PersonPicker
            label="Customer"
            name="customerId"
            path="/customers"
            value={customer}
            onChange={changeCustomer}
            required
            error={form.fields.customerId}
          />
          {state.status === 'user' && canAdd(state.user) && (
            <button type="button" onClick={() => setAdding(true)} className={`mt-2 cursor-pointer ${linkClass}`}>
              Add a new customer
            </button>
          )}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <PersonPicker
            label="Employee"
            name="assignedEmployeeId"
            path="/employees"
            value={employee}
            onChange={setEmployee}
            error={form.fields.assignedEmployeeId}
          />
          <PersonPicker
            label="Contractor"
            name="contractorId"
            path="/contractors"
            value={contractor}
            onChange={setContractor}
            error={form.fields.contractorId}
          />
          <CrewPicker crew={crew} onChange={setCrew} error={form.fields.crew} />
          <Field
            label="Start"
            name="scheduledStart"
            type="datetime-local"
            max={LATEST_TIME}
            defaultValue={initial.scheduledStart}
            onChange={(e) => setTimes({ ...times, start: e.target.value })}
            error={form.fields.scheduledStart}
          />
          <Field
            label="End"
            name="scheduledEnd"
            type="datetime-local"
            max={LATEST_TIME}
            defaultValue={initial.scheduledEnd}
            onChange={(e) => setTimes({ ...times, end: e.target.value })}
            error={form.fields.scheduledEnd}
          />
        </div>
        {canEmail &&
          (customer?.email === null ? (
            <p className="text-stone-600">This customer has no email address, so they cannot be emailed the visit time.</p>
          ) : (
            <Checkbox label="Email the customer the visit time" name="emailCustomer" defaultChecked />
          ))}
        {customer ? (
          <PlacePicker
            // The photos below have the customer's id as their key.
            key={`place-${customer.id}`}
            customerId={customer.id}
            value={placeId}
            onChange={(place) => {
              setPlaceId(place?.id ?? '');
              setAddress(place?.address ?? '');
            }}
            start={guessPlace ? { address } : undefined}
            suggest={request && newPlaceFrom(request)}
            none="Another address, just for this job"
            error={form.fields.placeId}
          />
        ) : (
          <input type="hidden" name="placeId" value="" />
        )}
        <TextArea
          label="Address"
          name="serviceAddress"
          rows={2}
          maxLength={500}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          hint={placeId ? 'Filled in from the place. A change here is only for this job.' : undefined}
          error={form.fields.serviceAddress}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Price in dollars"
            name="amountCents"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={initial.amountCents}
            error={form.fields.amountCents}
          />
          <Select label="Status" name="status" defaultValue={initial.status} onChange={() => setUnticked('')} error={form.fields.status}>
            {JOB_STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusNames[s]}
              </option>
            ))}
          </Select>
        </div>
        {job?.nextJobId ? (
          <input type="hidden" name="repeat" value={initial.repeat} />
        ) : (
          <Select
            label="Repeats"
            name="repeat"
            defaultValue={initial.repeat}
            hint="When this job is completed or cancelled, the next one is created with the same details."
            error={form.fields.repeat}
          >
            <option value="">Does not repeat</option>
            {repeatChoices(job).map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        )}
        <TextArea
          label="Description"
          name="description"
          rows={5}
          maxLength={5000}
          defaultValue={initial.description}
          hint="The customer and the contractor can see this. Use notes for anything internal."
          error={form.fields.description}
        />
        {customer && (
          <CallbackSelect
            key={`callback-${customer.id}`}
            customerId={customer.id}
            jobId={job?.id}
            chosen={callback}
            onChange={setCallback}
            error={form.fields.callbackOfId}
          />
        )}
        {!job && <ChecklistSelect error={form.fields.checklistId} />}
        {!job && customer && state.status === 'user' && isManager(state.user) && (
          <ProfilePhotoChoice key={customer.id} customerId={customer.id} chosen={photoIds} onChange={setPhotoIds} />
        )}
        {job && customer && customer.id !== job.customerId && (
          <p className="text-stone-600">
            With a new customer, this job loses its photos from the old customer&apos;s profile, and the new customer
            will not see photos already added to the job.
          </p>
        )}
        <FormError>{form.message}</FormError>
        {!saved && <WarningNotices warnings={warnings} />}
        {unticked && !saved && (
          <div role="alert" className="rounded-sm border-2 border-orange-700 bg-orange-50 p-4">
            <p className="text-lg font-semibold">{unticked} on the checklist</p>
            <p className="mt-2">Tick them on the job&apos;s page first, or complete the job as it is.</p>
          </div>
        )}
        {notEmailed && (
          <div role="alert" className="space-y-3 rounded-sm border-2 border-orange-700 bg-orange-50 p-4">
            <p className="text-lg font-semibold">The job is saved, but the customer was not emailed.</p>
            <p>{notEmailed.why}</p>
            <Link href={`/jobs/${notEmailed.id}`} className={linkClass}>
              Go to the job
            </Link>
          </div>
        )}
        <div className={notEmailed ? 'hidden' : 'grid gap-3 sm:grid-cols-2'}>
          <Button pending={form.pending || saved}>
            {hasWarnings(warnings) || unticked ? 'Save anyway' : job ? 'Save changes' : 'Create job'}
          </Button>
          <Link href={job ? `/jobs/${job.id}` : callbackFor ? `/jobs/${callbackFor.id}` : request ? `/requests/${request.id}` : startCustomer ? `/customers/${startCustomer.id}` : slot ? calendarHref({ date: slot.scheduledStart.slice(0, 10) }) : '/jobs'} className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
      {adding && (
        <AddCustomer
          onClose={() => setAdding(false)}
          onAdded={(added) => {
            changeCustomer(added);
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}
