import type { JobPlace } from '@/lib/jobs';
import { Detail } from './detail';
import { PhoneLink } from './phone-link';

type Contact = Pick<JobPlace, 'contactName' | 'contactPhone' | 'entryNote'>;

/** Who to call at a place and how to get in, inside a `<dl>`. Shows only what is filled in. */
export function PlaceContact({ place }: { place: Partial<Contact> | null }) {
  if (!place) return null;
  const { contactName, contactPhone, entryNote } = place;
  return (
    <>
      {(contactName || contactPhone) && (
        <Detail label="Person to call there">
          {contactName}
          {contactName && contactPhone && <br />}
          {contactPhone && <PhoneLink phone={contactPhone} />}
        </Detail>
      )}
      {entryNote && <Detail label="How to get in">{entryNote}</Detail>}
    </>
  );
}
