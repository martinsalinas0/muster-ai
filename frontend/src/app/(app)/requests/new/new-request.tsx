'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Problem, Redirect, UserOnly, Waiting } from '@/components/gate';
import { Button, FormError, Select, buttonClass } from '@/components/ui';
import { WorkFields } from '@/components/work-fields';
import { ApiError, api } from '@/lib/api';
import { loadAll } from '@/lib/calendar';
import { messageFor } from '@/lib/messages';
import { placeText, type OwnPlace } from '@/lib/places';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';
import { ELSEWHERE, readOwnRequest } from '@/lib/work-requests';

/** For customers. The company already knows how to reach them. */
export function NewRequest() {
  return (
    <UserOnly>
      {({ user, company }) => (user.role === 'customer' ? <Form companyName={company.name} /> : <Redirect to="/" />)}
    </UserOnly>
  );
}

function Form({ companyName }: { companyName: string }) {
  const router = useRouter();
  const { data: places, error, reload } = useLoad<OwnPlace[]>('/my/places', loadAll);
  // Stays true while the next page opens, so a request is not sent twice.
  const [saved, setSaved] = useState(false);
  const form = useForm(async (values) => {
    if (saved) return;
    const read = readOwnRequest(values);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    await api.request('POST', '/work-requests', read.body);
    setSaved(true);
    router.replace('/requests');
  });
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!places) return <Waiting />;
  const several = places.length > 1;
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Request work</h1>
      <p className="mt-2 mb-6 text-lg break-words text-stone-600">
        {companyName} already has your contact details.{!several && ' If the work is at another address, say so below.'}
      </p>
      <form method="post" onSubmit={form.onSubmit} className="space-y-5">
        {several && (
          <Select label="Where is the work?" name="placeId" defaultValue="" error={form.fields.placeId}>
            <option value="">Choose a place</option>
            {places.map((place) => (
              <option key={place.id} value={place.id}>
                {placeText(place)}
              </option>
            ))}
            <option value={ELSEWHERE}>Somewhere else (say where below)</option>
          </Select>
        )}
        <WorkFields errors={form.fields} />
        <FormError>{form.message}</FormError>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button pending={form.pending || saved}>Send request</Button>
          <Link href="/requests" className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
