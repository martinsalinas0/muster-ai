/** A job note as owners and employees see it. */
export interface JobNote {
  id: string;
  authorName: string;
  body: string;
  visibleToCustomer: boolean;
  visibleToContractor: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A note as the customer or contractor it is shared with sees it. */
export type SharedNote = Omit<JobNote, 'visibleToCustomer' | 'visibleToContractor'>;

export type NoteBody = Partial<Pick<JobNote, 'body' | 'visibleToCustomer' | 'visibleToContractor'>>;

export function audienceOf(note: Pick<JobNote, 'visibleToCustomer' | 'visibleToContractor'>): string {
  if (note.visibleToCustomer && note.visibleToContractor) return 'Shared with customer and contractor';
  if (note.visibleToCustomer) return 'Shared with customer';
  if (note.visibleToContractor) return 'Shared with contractor';
  return 'Internal';
}

/**
 * Turns the submitted note form into an API request, or null for an empty
 * note. A checkbox is only in the form data when ticked, so a note is shared
 * only by choice. When editing, the request holds only what changed.
 */
export function readNoteForm(submitted: Record<string, string>, note?: JobNote): NoteBody | null {
  const body = (submitted.body ?? '').replaceAll('\r\n', '\n').trim();
  if (!body) return null;
  const visibleToCustomer = submitted.visibleToCustomer !== undefined;
  const visibleToContractor = submitted.visibleToContractor !== undefined;
  if (!note) return { body, visibleToCustomer, visibleToContractor };
  return {
    ...(body !== note.body.replaceAll('\r\n', '\n') && { body }),
    ...(visibleToCustomer !== note.visibleToCustomer && { visibleToCustomer }),
    ...(visibleToContractor !== note.visibleToContractor && { visibleToContractor }),
  };
}
