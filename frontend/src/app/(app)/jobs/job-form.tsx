'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PersonPicker } from '@/components/person-picker';
import { ProfilePhotoChoice } from '@/components/photo-choice';
import { Button, Checkbox, Field, FormError, Select, TextArea, buttonClass, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { calendarHref, type Slot } from '@/lib/calendar';
import { loadSteps, untickedText } from '@/lib/checklists';
import { findClashes, type Clash } from '@/lib/clashes';
import { fromLocalInput, jobValues, readJobForm, repeatChoices, type JobBody } from '@/lib/job-form';
import { JOB_STATUSES, isOver, statusNames, type Job, type JobStatus } from '@/lib/jobs';
import { paperProblems } from '@/lib/papers';
import { addressOf, canAdd, type Person } from '@/lib/people';
import { isManager } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/use-form';
import { emailCustomer, emailProblem } from '@/lib/visits';
import { customerOf, jobFrom, type WorkRequest } from '@/lib/work-requests';
import { AddCustomer } from './add-customer';
import { ChecklistSelect } from './checklist-select';
import { ClashNotice } from './clash-notice';

const LATEST = '9999-12-31T23:59';

const person = (id?: string | null, name?: string | null): Person | null => (id ? { id, name: name ?? 'Unknown' } : null);

const affectsPeople = (body: JobBody) =>
  ['scheduledStart', 'scheduledEnd', 'assignedEmployeeId', 'contractorId', 'status'].some((name) => name in body);

const changesWork = (body: JobBody) => ['scheduledStart', 'scheduledEnd', 'contractorId'].some((name) => name in body);

/** Which of the contractor's papers will have run out by the job. */
async function findExpired(contractorId: string, time: string): Promise<string[]> {
  try {
    const { expiries = [] } = await api.request<Person>('GET', `/contractors/${contractorId}`);
    return paperProblems(expiries, time.slice(0, 10) || null);
  } catch (err) {
    // Deleted meanwhile: saving says so.
    if (err instanceof ApiError && err.status === 404) return [];
    throw err;
  }
}

/** Creates a job, perhaps at a time picked on the calendar or from a work request, or edits the given one. */
export function JobForm({ job, slot, request }: { job?: Job; slot?: Slot | null; request?: WorkRequest }) {
  const router = useRouter();
  const { state } = useSession();
  const element = useRef<HTMLFormElement>(null);
  const [initial] = useState(() => {
    const asked = request && jobFrom(request);
    return {
      ...jobValues(job),
      ...(slot && { ...slot, status: 'scheduled' }),
      ...(asked && { title: asked.title, description: asked.description ?? '', serviceAddress: asked.serviceAddress ?? '' }),
    };
  });
  const [customer, setCustomer] = useState(() => (request ? customerOf(request) : person(job?.customerId, job?.customerName)));
  const [employee, setEmployee] = useState(() => person(job?.assignedEmployeeId, job?.assignedEmployeeName));
  const [contractor, setContractor] = useState(() => person(job?.contractorId, job?.contractorName));
  const [address, setAddress] = useState(initial.serviceAddress);
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  // Stays true while the next page opens, so a job is not created twice.
  const [saved, setSaved] = useState(false);
  const [times, setTimes] = useState({ start: initial.scheduledStart, end: initial.scheduledEnd });
  const [clashes, setClashes] = useState<Clash[]>([]);
  // The times and people the warning was about. Changing them checks again.
  const [warnedFor, setWarnedFor] = useState('');
  const [expired, setExpired] = useState<string[]>([]);
  const [unticked, setUnticked] = useState('');
  const [notEmailed, setNotEmailed] = useState<{ id: string; why: string } | null>(null);

  const form = useForm(async (values) => {
    if (saved) return;
    const read = readJobForm(values, job);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    const status = (values.status ?? 'new') as JobStatus;
    const booking = {
      id: job?.id,
      scheduledStart: fromLocalInput(values.scheduledStart ?? ''),
      scheduledEnd: fromLocalInput(values.scheduledEnd ?? ''),
      assignedEmployeeId: values.assignedEmployeeId || null,
      contractorId: values.contractorId || null,
    };
    const asked = JSON.stringify(booking);
    if (affectsPeople(read.body) && !isOver(status) && asked !== warnedFor) {
      const [found, papers] = await Promise.all([
        findClashes(booking),
        booking.contractorId && changesWork(read.body)
          ? findExpired(booking.contractorId, values.scheduledEnd || values.scheduledStart || '')
          : [],
      ]);
      setClashes(found);
      setExpired(papers);
      setWarnedFor(asked);
      if (found.length > 0 || papers.length > 0) return;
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
  const customerAddress = customer ? addressOf(customer) : '';

  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">{job ? 'Edit job' : 'New job'}</h1>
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
            onChange={(next) => {
              setCustomer(next);
              setPhotoIds([]);
            }}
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
          <Field
            label="Start"
            name="scheduledStart"
            type="datetime-local"
            max={LATEST}
            defaultValue={initial.scheduledStart}
            onChange={(e) => setTimes({ ...times, start: e.target.value })}
            error={form.fields.scheduledStart}
          />
          <Field
            label="End"
            name="scheduledEnd"
            type="datetime-local"
            max={LATEST}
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
        <div>
          <TextArea
            label="Address"
            name="serviceAddress"
            rows={2}
            maxLength={500}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            error={form.fields.serviceAddress}
          />
          {customerAddress && customerAddress !== address.trim() && (
            <button
              type="button"
              onClick={() => setAddress(customerAddress)}
              className={`mt-2 cursor-pointer text-left ${linkClass}`}
            >
              Use customer&apos;s address: {customerAddress}
            </button>
          )}
        </div>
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
        {clashes.length > 0 && !saved && (
          <ClashNotice clashes={clashes}>
            <p className="mt-2">Change the time or the person, or save it as it is.</p>
          </ClashNotice>
        )}
        {expired.length > 0 && !saved && (
          <div role="alert" className="rounded-sm border-2 border-orange-700 bg-orange-50 p-4">
            <p className="text-lg font-semibold">The contractor&apos;s paperwork</p>
            <ul className="mt-2 space-y-1">
              {expired.map((problem, i) => (
                <li key={i}>{problem}</li>
              ))}
            </ul>
            <p className="mt-2">Choose someone else, or save it as it is.</p>
          </div>
        )}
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
            {clashes.length > 0 || expired.length > 0 || unticked ? 'Save anyway' : job ? 'Save changes' : 'Create job'}
          </Button>
          <Link href={job ? `/jobs/${job.id}` : request ? `/requests/${request.id}` : slot ? calendarHref({ date: slot.scheduledStart.slice(0, 10) }) : '/jobs'} className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
      {adding && (
        <AddCustomer
          onClose={() => setAdding(false)}
          onAdded={(added) => {
            setCustomer(added);
            setPhotoIds([]);
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}
