import { formatDay } from '@/lib/jobs';
import type { JobReport } from '@/lib/job-report';
import { placeName } from '@/lib/places';
import { CompanyLines, Logo } from './company-lines';
import { Detail } from './detail';
import { PhotoImage } from './photo-image';

interface Props {
  report: JobReport;
  /** Where a photo is, by its place in the list. */
  photoPath: (index: number) => string;
  loadPhoto: (path: string) => Promise<Blob>;
}

/** What was done on a job, for its customer. */
export function JobReportView({ report, photoPath, loadPhoto }: Props) {
  const { company, title, completedAt, placeLabel, serviceAddress, photos, notes } = report;
  return (
    <article className="max-w-3xl">
      <Logo company={company} />
      <p className="text-lg text-stone-600">Job report</p>
      <h1 className="text-4xl break-words">{title}</h1>
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2">
        <Detail label="Done by">
          <CompanyLines company={company} />
        </Detail>
        <Detail label="Completed">{formatDay(completedAt)}</Detail>
        {serviceAddress && (
          <Detail label="Where">
            {placeName(placeLabel) && <span className="block">{placeLabel}</span>}
            <span className="whitespace-pre-line">{serviceAddress}</span>
          </Detail>
        )}
      </dl>
      {notes.length > 0 && (
        <section aria-labelledby="report-notes" className="mt-8">
          <h2 id="report-notes" className="text-2xl">
            Notes
          </h2>
          <ul className="mt-3 border-t border-stone-300">
            {notes.map((note, i) => (
              <li key={i} className="border-b border-stone-300 py-4">
                <p className="text-lg break-words whitespace-pre-line">{note.body}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {photos.length > 0 && (
        <section aria-labelledby="report-photos" className="mt-8">
          <h2 id="report-photos" className="text-2xl">
            Photos
          </h2>
          <ul className="mt-3 grid items-start gap-6 sm:grid-cols-2">
            {photos.map(({ caption }, i) => (
              <li key={i}>
                <PhotoImage path={photoPath(i)} load={loadPhoto} alt={caption ?? `Photo ${i + 1}`} className="min-h-40 w-full rounded-sm" />
                {caption && <p className="mt-1 break-words">{caption}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
