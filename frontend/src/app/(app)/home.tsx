'use client';

import { Redirect, UserOnly } from '@/components/gate';

/** Everyone starts at their jobs. */
export function Home() {
  return <UserOnly>{() => <Redirect to="/jobs" />}</UserOnly>;
}
