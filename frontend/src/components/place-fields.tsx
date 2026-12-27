import type { Place, PlaceField } from '@/lib/places';
import { Field, TextArea } from './ui';

interface Props {
  place?: Partial<Pick<Place, PlaceField | 'isMain'>>;
  errors: Record<string, string | undefined>;
}

/** What is known about a place. The main one's address is on the customer. */
export function PlaceFields({ place, errors }: Props) {
  const field = (name: PlaceField, maxLength: number) => ({
    ...{ name, maxLength, autoComplete: 'off', error: errors[name] },
    defaultValue: place?.[name] ?? '',
  });
  return (
    <>
      <Field label="Name" {...field('name', 200)} hint="Optional. For example: Oak St duplex." />
      {!place?.isMain && (
        <>
          <Field label="Address" {...field('addressLine1', 200)} />
          <Field label="Apartment or suite" {...field('addressLine2', 200)} />
          <div className="grid gap-5 sm:grid-cols-[2fr_1fr_1fr]">
            <Field label="City" {...field('city', 100)} />
            <Field label="State" {...field('state', 100)} />
            <Field label="ZIP" {...field('postalCode', 20)} />
          </div>
        </>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Person to call there" {...field('contactName', 200)} hint="For example a tenant." />
        <Field label="Their phone" type="tel" {...field('contactPhone', 50)} />
      </div>
      <TextArea
        label="How to get in"
        rows={3}
        {...field('entryNote', 1000)}
        hint="For example a gate code. Employees and the contractors on a job here see this and who to call. The customer does not."
      />
    </>
  );
}
