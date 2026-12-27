'use client';

import { useState } from 'react';
import { DateRange } from '@/components/date-range';
import { Button, FormError } from '@/components/ui';
import { api } from '@/lib/api';
import { EXPORTS, exportFileName, exportPath, rangeOf, rangeProblem, type ExportKind } from '@/lib/exports';
import { messageFor } from '@/lib/messages';
import { saveFile } from '@/lib/save-file';

/** Files for the accountant. */
export function ExportPage() {
  const [range, setRange] = useState(() => rangeOf('this-month'));
  const [pending, setPending] = useState<ExportKind | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const problem = rangeProblem(range);

  async function download(kind: ExportKind, title: string) {
    setPending(kind);
    setMessage('');
    setError(null);
    try {
      saveFile(await api.file(exportPath(kind, range)), exportFileName(kind, range));
      setMessage(`${title} downloaded`);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Export</h1>
      <p className="mt-2 text-stone-600">
        Files for your accountant. They open in Excel, Google Sheets, and Numbers. Anyone with a file can read it, so be
        careful where you send it.
      </p>
      <DateRange range={range} onChange={setRange} />
      <ul className="mt-6 border-t-2 border-stone-200">
        {EXPORTS.map(({ kind, title, about }) => (
          <li key={kind} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-stone-300 py-4">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="text-xl">{title}</h2>
              <p className="text-stone-600">{about}</p>
            </div>
            <Button
              kind="secondary"
              inline
              aria-label={`Download ${title.toLowerCase()}`}
              pending={pending === kind}
              disabled={pending !== null || (kind !== 'customers' && problem !== null)}
              onClick={() => download(kind, title)}
            >
              Download
            </Button>
          </li>
        ))}
      </ul>
      <p role="status" className="mt-3 min-h-6 text-stone-600">
        {message}
      </p>
      <FormError>{error}</FormError>
      <p className="mt-2 text-stone-600">
        Drafts are left out. Void invoices are listed as 0.00, so no number is missing and totals still add up. What is paid
        and owed is as of today.
      </p>
    </div>
  );
}
