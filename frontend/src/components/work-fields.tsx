import { Field, TextArea } from './ui';

/** What someone asks for, on the public form and the customers' own. */
export function WorkFields({ errors }: { errors: Record<string, string> }) {
  return (
    <>
      <TextArea
        label="What do you need?"
        name="description"
        rows={5}
        maxLength={2000}
        required
        error={errors.description}
      />
      <Field
        label="When suits you?"
        name="preferredTime"
        maxLength={200}
        autoComplete="off"
        hint="Optional. For example: weekday mornings."
        error={errors.preferredTime}
      />
    </>
  );
}
