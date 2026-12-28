import type { CompanyDetails } from './api';

/** What was done on a completed job, as its customer sees it. */
export interface JobReport {
  company: CompanyDetails;
  title: string;
  completedAt: string;
  placeLabel: string | null;
  serviceAddress: string | null;
  /** Asked for by their place in this list. */
  photos: { caption: string | null }[];
  notes: { body: string; createdAt: string }[];
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What a report holds, for whoever is about to send it. */
export function reportSummary({ photos, notes }: Pick<JobReport, 'photos' | 'notes'>): string {
  if (photos.length === 0 && notes.length === 0) {
    return 'No photos or notes are shared with the customer yet, so there is little to see. Share some on the job first.';
  }
  const parts = [photos.length > 0 && count(photos.length, 'photo'), notes.length > 0 && count(notes.length, 'note')];
  return `It has ${parts.filter(Boolean).join(' and ')} that you shared with the customer.`;
}
