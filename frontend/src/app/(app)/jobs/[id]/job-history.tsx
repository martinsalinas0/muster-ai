'use client';

import { useRef, useState } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { historyLines, type HistoryEntry } from '@/lib/job-history';
import { formatTime, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';
import { NotePager } from '@/components/note-pager';

/** Who changed what on the job, newest first. Only for staff. */
export function JobHistory({ jobId }: { jobId: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad<Page<HistoryEntry>>(`/jobs/${jobId}/history?pageSize=10&page=${page}`);

  return (
    <section aria-labelledby="history" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6">
      <h2 ref={heading} id="history" tabIndex={-1} className="text-2xl outline-none">
        History
      </h2>
      <p className="text-stone-600">Only your company sees this. Notes, photos, and the checklist keep their own names and dates.</p>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.items.length === 0 ? (
        <p className="mt-4 text-lg text-stone-600">Nothing yet. Changes from now on show here.</p>
      ) : (
        <div aria-busy={loading}>
          <ol className="mt-4 border-t border-stone-300">
            {data.items.map((entry) => (
              <li key={entry.id} className="border-b border-stone-300 py-3">
                <p className="text-stone-600">
                  <span className="font-semibold break-words text-charcoal">{entry.byName ?? 'The customer, through a private link'}</span>
                  <span className="ml-3">{formatTime(entry.createdAt)}</span>
                </p>
                <ul>
                  {historyLines(entry).map((line, i) => (
                    <li key={i} className="break-words">
                      {line}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <NotePager
            what="changes"
            pagination={data.pagination}
            onTurn={(to) => {
              setPage(to);
              heading.current?.focus();
            }}
          />
        </div>
      )}
    </section>
  );
}
