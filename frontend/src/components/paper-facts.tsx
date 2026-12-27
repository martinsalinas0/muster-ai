'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/invoices';
import { messageFor } from '@/lib/messages';
import { expiryOf, paperFileName, type Paper } from '@/lib/papers';
import { saveFile } from '@/lib/save-file';
import { ExpiryBadge } from './expiry-badge';
import { FormError, linkClass } from './ui';

/** One paper as anyone reads it. */
export function PaperFacts({ paper }: { paper: Paper }) {
  if (paper.kind === 'w9') return <p className="text-lg">Received {paper.receivedOn && formatDate(paper.receivedOn)}</p>;
  const { text, level } = expiryOf(paper.expiresOn);
  return (
    <div className="min-w-0 space-y-1 break-words">
      <p className="text-lg font-semibold">{paper.issuer ?? paper.number ?? 'No details'}</p>
      {paper.issuer && paper.number && <p className="text-stone-600">Number {paper.number}</p>}
      <p>
        <ExpiryBadge text={text} level={level} />
        {level === 'soon' && paper.expiresOn && <span className="ml-2 text-stone-600">{formatDate(paper.expiresOn)}</span>}
      </p>
    </div>
  );
}

/** Downloads the copy. Its address needs the access token, so a plain link would not work. */
export function PaperDownload({ path, paper, who }: { path: string; paper: Paper; who: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setPending(true);
    setError(null);
    try {
      saveFile(await api.file(`${path}/${paper.id}/file`), paperFileName(paper, who));
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" disabled={pending} onClick={download} className={`cursor-pointer ${linkClass}`}>
        {pending ? 'Downloading...' : `Download ${paper.fileType === 'pdf' ? 'PDF' : 'picture'}`}
      </button>
      {error && <FormError>{error}</FormError>}
    </>
  );
}
