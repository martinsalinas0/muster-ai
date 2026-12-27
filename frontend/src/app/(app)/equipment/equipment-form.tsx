'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Redirect, UserOnly, isStaff } from '@/components/gate';
import { PlacePicker } from '@/components/place-picker';
import { Button, Checkbox, Field, FormError, TextArea, buttonClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { EQUIPMENT_FIELDS, canEditEquipment, readEquipmentForm, type Equipment } from '@/lib/equipment';
import { useForm } from '@/lib/use-form';

interface Props {
  equipment?: Equipment;
  /** Where new equipment belongs: to a customer, or to the customer of a job, which it is then linked to. */
  owner?: { customerId: string } | { jobId: string };
  startPlaceId?: string;
  /** Where to go afterwards. */
  back: string;
}

export function EquipmentForm(props: Props) {
  return (
    <UserOnly>
      {({ user }) => (canEditEquipment(user) ? <Form {...props} staff={isStaff(user)} /> : <Redirect to="/" />)}
    </UserOnly>
  );
}

function Form({ equipment, owner, startPlaceId, back, staff }: Props & { staff: boolean }) {
  const router = useRouter();
  // Stays true while the next page opens, so nothing is added twice.
  const [saved, setSaved] = useState(false);
  const form = useForm(async (values) => {
    if (saved) return;
    const read = readEquipmentForm(values, staff, equipment);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    if (!equipment) await api.request('POST', '/equipment', { ...owner, ...read.body });
    else if (Object.keys(read.body).length > 0) await api.request('PATCH', `/equipment/${equipment.id}`, read.body);
    setSaved(true);
    router.replace(back);
  });
  const [placeId, setPlaceId] = useState(equipment?.placeId ?? startPlaceId ?? '');
  const customerId = equipment?.customerId ?? (owner && 'customerId' in owner ? owner.customerId : undefined);
  const date = { type: 'date', max: '9999-12-31' };

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-4xl">{equipment ? 'Edit equipment' : 'New equipment'}</h1>
      <form method="post" onSubmit={form.onSubmit} className="space-y-5">
        <div className="grid items-start gap-5 sm:grid-cols-2">
          {EQUIPMENT_FIELDS.map((field) => (
            <Field
              key={field.name}
              {...field}
              autoComplete="off"
              defaultValue={equipment?.[field.name] ?? ''}
              error={form.fields[field.name]}
            />
          ))}
          <div className="hidden sm:block" />
          <Field label="Installed on" name="installedOn" {...date} defaultValue={equipment?.installedOn ?? ''} error={form.fields.installedOn} />
          <Field
            label="Warranty until"
            name="warrantyUntil"
            {...date}
            defaultValue={equipment?.warrantyUntil ?? ''}
            hint="The last day it is covered."
            error={form.fields.warrantyUntil}
          />
        </div>
        {staff && customerId && (
          <PlacePicker
            customerId={customerId}
            value={placeId}
            onChange={(place) => setPlaceId(place?.id ?? '')}
            none={equipment ? 'Not at a saved place' : 'Main address'}
            quiet
            error={form.fields.placeId}
          />
        )}
        {staff && (
          <TextArea
            label="Notes"
            name="notes"
            rows={4}
            maxLength={5000}
            defaultValue={equipment?.notes ?? ''}
            hint="Only your company sees these, never the customer or a contractor."
            error={form.fields.notes}
          />
        )}
        {staff && equipment && (
          <Checkbox
            label="Still in use"
            name="isActive"
            defaultChecked={equipment.isActive}
            hint="Untick this when it was replaced or removed. Its history stays."
          />
        )}
        <FormError>{form.message}</FormError>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button pending={form.pending || saved}>{equipment ? 'Save changes' : 'Add equipment'}</Button>
          <Link href={back} className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
