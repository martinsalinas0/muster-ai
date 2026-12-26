'use client';

import { UserOnly, isStaff } from '@/components/gate';
import { JobDetails } from './job-details';
import { SharedJobDetails } from './shared-job';

export function JobPage({ id }: { id: string }) {
  return (
    <UserOnly>
      {({ user }) => (isStaff(user) ? <JobDetails id={id} /> : <SharedJobDetails id={id} role={user.role} />)}
    </UserOnly>
  );
}
