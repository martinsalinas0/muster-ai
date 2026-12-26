'use client';

import { JobForm } from '../../job-form';
import { WithJob } from '../../with-job';

export function EditJob({ id }: { id: string }) {
  return <WithJob id={id}>{(job) => <JobForm job={job} />}</WithJob>;
}
