'use client';

import { useCallback } from 'react';
import { JobReportView } from '@/components/job-report-view';
import { api } from '@/lib/api';
import type { JobReport } from '@/lib/job-report';
import { WithLink } from '../with-link';

export function LinkedReport() {
  return <WithLink<JobReport> what="job-report">{(report, token) => <Report report={report} token={token} />}</WithLink>;
}

function Report({ report, token }: { report: JobReport; token: string }) {
  const load = useCallback((index: string) => api.openReportPhoto(token, Number(index)), [token]);
  return <JobReportView report={report} photoPath={String} loadPhoto={load} />;
}
