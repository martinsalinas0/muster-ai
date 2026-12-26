'use client';

import { UserOnly } from '@/components/gate';
import { JobsList } from './jobs-list';

export function JobsPage() {
  return <UserOnly>{({ user, company }) => <JobsList user={user} company={company} />}</UserOnly>;
}
