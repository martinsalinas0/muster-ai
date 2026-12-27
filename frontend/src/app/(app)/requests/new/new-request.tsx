'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Redirect, UserOnly } from '@/components/gate';
import { Button, FormError, buttonClass } from '@/components/ui';
import { WorkFields } from '@/components/work-fields';
import { ApiError, api } from '@/lib/api';
import { useForm } from '@/lib/use-form';
import { readOwnRequest } from '@/lib/work-requests';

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
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Request work</h1>
      <p className="mt-2 mb-6 text-lg break-words text-stone-600">
        {companyName} already has your contact details. If the work is at another address, say so below.
      </p>
      <form method="post" onSubmit={form.onSubmit} className="space-y-5">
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
