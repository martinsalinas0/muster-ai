import { Field } from '@/components/ui';

interface Props {
  prefix?: string;
  defaultEmail?: string;
  errors: { email?: string; password?: string };
}

/** The email and first password of a new login. */
export function LoginFields({ prefix = '', defaultEmail, errors }: Props) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field
        label="Login email"
        name={`${prefix}email`}
        type="email"
        maxLength={254}
        required
        autoComplete="off"
        defaultValue={defaultEmail}
        error={errors.email}
      />
      <Field
        label="First password"
        name={`${prefix}password`}
        type="password"
        minLength={8}
        required
        autoComplete="new-password"
        hint="At least 8 characters. Muster does not email it, so tell them yourself."
        error={errors.password}
      />
    </div>
  );
}
