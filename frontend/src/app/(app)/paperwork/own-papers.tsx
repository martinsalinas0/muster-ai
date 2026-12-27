'use client';

import { Problem, Redirect, UserOnly, Waiting } from '@/components/gate';
import { PaperDownload, PaperFacts } from '@/components/paper-facts';
import { loadAll } from '@/lib/calendar';
import { messageFor } from '@/lib/messages';
import { paperNames, type Paper, type PaperKind } from '@/lib/papers';
import { useLoad } from '@/lib/use-load';

/** For contractors, to look at. Staff find papers on the contractor's page. */
export function OwnPapers() {
  return (
    <UserOnly>
      {({ user, company }) => (user.role === 'contractor' ? <List who={user.name} company={company.name} /> : <Redirect to="/" />)}
    </UserOnly>
  );
}

function List({ who, company }: { who: string; company: string }) {
  const { data, error, reload } = useLoad<Paper[]>('/my/papers', loadAll);
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Your paperwork</h1>
      <p className="mt-2 mb-5 text-stone-600">What {company} has on file for you. Send them a new copy when something runs out.</p>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : (
        <div className="space-y-6">
          {(['license', 'insurance', 'w9'] as PaperKind[]).map((kind) => {
            const papers = data.filter((paper) => paper.kind === kind);
            return (
              <section key={kind} aria-label={paperNames[kind]}>
                <h2 className="text-2xl">{paperNames[kind]}</h2>
                {papers.length === 0 ? (
                  <p className="text-lg text-stone-600">Not on file.</p>
                ) : (
                  <ul className="mt-2 border-t-2 border-stone-200">
                    {papers.map((paper) => (
                      <li key={paper.id} className="space-y-2 border-b border-stone-300 py-3">
                        <PaperFacts paper={paper} />
                        {paper.fileType && <PaperDownload path="/my/papers" paper={paper} who={who} />}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
