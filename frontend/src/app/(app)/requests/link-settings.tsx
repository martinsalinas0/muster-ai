'use client';

import { useState } from 'react';
import { Confirm } from '@/components/confirm';
import { Button, FormError, controlClass } from '@/components/ui';
import { api } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';
import type { RequestLink } from '@/lib/work-requests';

const PATH = '/work-requests/link';

/** The public link: owners and admins copy it, and owners switch or replace it. */
export function LinkSettings({ isOwner }: { isOwner: boolean }) {
  const loaded = useLoad<RequestLink>(PATH);
  const [changed, setChanged] = useState<RequestLink | null>(null);
  const [pending, setPending] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const link = changed ?? loaded.data;

  async function change(body: { isOn?: boolean; replace?: true }) {
    setChanged(await api.request<RequestLink>('PATCH', PATH, body));
    setMessage('');
  }

  async function toggle(isOn: boolean) {
    setPending(true);
    setError(null);
    try {
      await change({ isOn });
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Copied');
    } catch {
      setMessage('Could not copy. Select the link and copy it yourself.');
    }
  }

  return (
    <section aria-labelledby="link" className="mt-5 rounded-sm border-2 border-stone-300 p-4">
      <h2 id="link" className="text-2xl">
        Your link
      </h2>
      {loaded.error && !link ? (
        <FormError>{messageFor(loaded.error)}</FormError>
      ) : !link ? (
        <p role="status" className="mt-2 text-stone-600">
          Loading...
        </p>
      ) : (
        <div className="mt-2 space-y-3">
          {link.isOn && link.url ? (
            <>
              <p>Anyone with this link can send you a request. Put it on your website or in a message.</p>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <input
                  readOnly
                  aria-label="Your link"
                  value={link.url}
                  onFocus={(e) => e.target.select()}
                  className={controlClass()}
                />
                <Button kind="secondary" onClick={() => copy(link.url!)}>
                  Copy link
                </Button>
              </div>
              <p role="status" className="font-semibold empty:hidden">
                {message}
              </p>
            </>
          ) : (
            <p>
              The link is off, so only customers with a login can send you requests.
              {!isOwner && ' An owner can turn it on.'}
            </p>
          )}
          {isOwner &&
            (replacing ? (
              <Confirm
                question="Replace the link?"
                consequence="The old one stops working everywhere you have put it."
                confirm="Yes, replace it"
                cancel="Keep it"
                onCancel={() => setReplacing(false)}
                action={async () => {
                  await change({ replace: true });
                  setReplacing(false);
                }}
              />
            ) : (
              <div className="flex flex-wrap gap-3">
                <Button inline kind={link.isOn ? 'secondary' : 'primary'} pending={pending} onClick={() => toggle(!link.isOn)}>
                  {link.isOn ? 'Turn off' : 'Turn on'}
                </Button>
                {link.isOn && (
                  <Button inline kind="secondary" disabled={pending} onClick={() => setReplacing(true)}>
                    Replace link
                  </Button>
                )}
              </div>
            ))}
          <FormError>{error}</FormError>
        </div>
      )}
    </section>
  );
}
