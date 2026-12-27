import { dayFromNow, formatDate } from './invoices';
import { PhotoError, shrinkPhoto } from './photos';

export type PaperKind = 'license' | 'insurance' | 'w9';

/** A contractor's license, insurance, or W-9. Dates look like 2027-01-31. */
export interface Paper {
  id: string;
  kind: PaperKind;
  number: string | null;
  issuer: string | null;
  /** The last day it counts. */
  expiresOn: string | null;
  /** W-9 only, which has nothing else. */
  receivedOn: string | null;
  fileType: 'jpeg' | 'pdf' | null;
  /** Missing for contractors. */
  updatedByName?: string;
  updatedAt?: string;
}

/** When a contractor's license or insurance runs out. */
export interface Expiry {
  kind: 'license' | 'insurance';
  expiresOn: string;
}

export const paperNames: Record<PaperKind, string> = { license: 'License', insurance: 'Insurance', w9: 'W-9' };

const WARN_DAYS = 30;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** How a date looks from today, and whether someone should act on it. */
export function expiryOf(expiresOn: string | null, today = dayFromNow()): { text: string; level: 'expired' | 'soon' | 'fine' } {
  if (!expiresOn) return { text: 'No expiry date', level: 'fine' };
  const days = daysBetween(today, expiresOn);
  if (days < 0) return { text: `Expired ${formatDate(expiresOn)}`, level: 'expired' };
  if (days > WARN_DAYS) return { text: `Good until ${formatDate(expiresOn)}`, level: 'fine' };
  return { text: days === 0 ? 'Expires today' : days === 1 ? 'Expires tomorrow' : `Expires in ${days} days`, level: 'soon' };
}

/** Such as "Insurance expires in 12 days", for the ones to act on. */
export const urgentLabels = (expiries: readonly Expiry[] = [], today = dayFromNow()) =>
  expiries.flatMap(({ kind, expiresOn }) => {
    const { text, level } = expiryOf(expiresOn, today);
    return level === 'fine' ? [] : [{ text: `${paperNames[kind]} ${text[0]!.toLowerCase()}${text.slice(1)}`, level }];
  });

/** What will have run out by the last day of a job, or by today for one without a date. */
export const paperProblems = (expiries: readonly Expiry[], jobDay: string | null, today = dayFromNow()): string[] =>
  expiries
    .filter(({ expiresOn }) => expiresOn < (jobDay ?? today))
    .map(({ kind, expiresOn }) =>
      expiresOn < today
        ? `${paperNames[kind]} expired ${formatDate(expiresOn)}`
        : `${paperNames[kind]} expires before this job, on ${formatDate(expiresOn)}`,
    );

const FIELDS = ['number', 'issuer', 'expiresOn'] as const;

/** Turns the form into an API request. When editing, it holds only what changed, and may be empty. */
export function readPaperForm(
  kind: PaperKind,
  submitted: Record<string, string>,
  before?: Paper,
): { body: Record<string, unknown> } | { errors: Record<string, string> } {
  if (kind === 'w9') {
    const { receivedOn } = submitted;
    if (!receivedOn) return { errors: { receivedOn: 'Enter the day you received it' } };
    return { body: before ? (receivedOn === before.receivedOn ? {} : { receivedOn }) : { kind, receivedOn } };
  }
  const body: Record<string, unknown> = before ? {} : { kind };
  for (const field of FIELDS) {
    const value = (submitted[field] ?? '').trim();
    if (!before || value !== (before[field] ?? '')) body[field] = value || null;
  }
  if (!before && FIELDS.every((field) => !body[field])) return { errors: { number: 'Fill in at least one of these' } };
  return { body };
}

const MAX_BYTES = 10 * 1024 * 1024;
/** Larger than for photos, so that small print stays readable. */
const LONGEST_SIDE = 2600;

/** A PDF is sent as it is, and a picture as a smaller JPEG. */
export async function readPaperFile(file: File): Promise<Blob> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const ready = isPdf ? file.slice(0, file.size, 'application/pdf') : await shrinkPhoto(file, LONGEST_SIDE);
  if (ready.size > MAX_BYTES) throw new PhotoError('This file is larger than 10 MB. Try a smaller one.');
  return ready;
}

export const paperFileName = ({ kind, fileType }: Pick<Paper, 'kind' | 'fileType'>, who: string) =>
  `${who} ${paperNames[kind].toLowerCase()}`.replace(/[^\p{L}\p{N}]+/gu, '-') + (fileType === 'pdf' ? '.pdf' : '.jpg');
