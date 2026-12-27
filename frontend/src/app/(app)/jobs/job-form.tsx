'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PersonPicker } from '@/components/person-picker';
import { ProfilePhotoChoice } from '@/components/photo-choice';
import { Button, Field, FormError, Select, TextArea, buttonClass, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { calendarHref, type Slot } from '@/lib/calendar';
import { jobValues, readJobForm, repeatChoices } from '@/lib/job-form';
import { JOB_STATUSES, statusNames, type Job } from '@/lib/jobs';
import { addressOf, canAdd, type Person } from '@/lib/people';
import { isManager } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/use-form';
import { AddCustomer } from './add-customer';

const LATEST = '9999-12-31T23:59';

const person = (id?: string | null, name?: string | null): Person | null => (id ? { id, name: name ?? 'Unknown' } : null);

/** Creates a job, perhaps at a time picked on the calendar, or edits the given one. */
export function JobForm({ job, slot }: { job?: Job; slot?: Slot | null }) {
  const router = useRouter();
  const { state } = useSession();
  const element = useRef<HTMLFormElement>(null);
  const [initial] = useState(() => ({ ...jobValues(job), ...(slot && { ...slot, status: 'scheduled' }) }));
  const [customer, setCustomer] = useState(() => person(job?.customerId, job?.customerName));
  const [employee, setEmployee] = useState(() => person(job?.assignedEmployeeId, job?.assignedEmployeeName));
  const [contractor, setContractor] = useState(() => person(job?.contractorId, job?.contractorName));
  const [address, setAddress] = useState(initial.serviceAddress);
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  // Stays true while the next page opens, so a job is not created twice.
  const [saved, setSaved] = useState(false);

  const form = useForm(async (values) => {
    if (saved) return;
    const read = readJobForm(values, job);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    let id = job?.id;
    if (!job) id = (await api.request<Job>('POST', '/jobs', { ...read.body, ...(photoIds.length > 0 && { profilePhotoIds: photoIds }) })).id;
    else if (Object.keys(read.body).length > 0) await api.request('PATCH', `/jobs/${job.id}`, read.body);
    setSaved(true);
    router.replace(`/jobs/${id}`);
  });

  useEffect(() => {
    if (!form.pending) element.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [form.pending]);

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
            error={form.fields.scheduledStart}
          />
          <Field
            label="End"
            name="scheduledEnd"
            type="datetime-local"
            max={LATEST}
            defaultValue={initial.scheduledEnd}
            error={form.fields.scheduledEnd}
          />
        </div>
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
          <Select label="Status" name="status" defaultValue={initial.status} error={form.fields.status}>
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
        <div className="grid gap-3 sm:grid-cols-2">
          <Button pending={form.pending || saved}>{job ? 'Save changes' : 'Create job'}</Button>
          <Link href={job ? `/jobs/${job.id}` : slot ? calendarHref({ date: slot.scheduledStart.slice(0, 10) }) : '/jobs'} className={buttonClass('secondary')}>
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
