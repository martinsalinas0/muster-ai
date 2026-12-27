import type { Metadata } from 'next';
import { SignupForm } from './signup-form';

// The address holds an invitation: keep it out of search engines and other sites' logs.
export const metadata: Metadata = { title: 'Set up your company', robots: { index: false }, referrer: 'no-referrer' };

export default function Page() {
  return <SignupForm />;
}
