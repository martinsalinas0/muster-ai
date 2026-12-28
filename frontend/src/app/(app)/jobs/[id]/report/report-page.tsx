'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { JobReportView } from '@/components/job-report-view';
import { Button, FormError, linkClass } from '@/components/ui';
import { api } from '@/lib/api';
import { reportSummary, type JobReport } from '@/lib/job-report';
import { formatTime, type Job } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';
import { emailProblem } from '@/lib/visits';
import { WithJob } from '../../with-job';

/** The report exactly as the customer gets it, to look at before sending it. */
export function ReportPage({ id }: { id: string }) {
  return (
    <>
      <p className="mb-5">
        <Link href={`/jobs/${id}`} className={linkClass}>
          Back to the job
        </Link>
      </p>
      <WithJob id={id}>
        {(job) =>
          job.status === 'completed' ? (
            <Preview loaded={job} />
          ) : (
            <>
              <h1 className="text-4xl">Job report</h1>
              <p className="mt-3 text-lg">A job has a report once it is completed.</p>
            </>
          )
        }
      </WithJob>
    </>
  );
}

function Preview({ loaded }: { loaded: Job }) {
  const path = `/jobs/${loaded.id}/report`;
  const [job, setJob] = useState(loaded);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { data, error, reload } = useLoad<JobReport>(path);
  if (error) return <Problem message={messageFor(error)} retry={reload} />;
  if (!data) return <Waiting />;

  async function send() {
    setSending(true);
    setProblem(null);
    try {
      setJob(await api.request<Job>('POST', `${path}/email`));
    } catch (err) {
      setProblem(`The report was not sent. ${emailProblem(err)}`);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <div className="mb-8 max-w-3xl space-y-3 rounded-sm border-2 border-stone-300 p-4">
        <p className="text-lg">This is what {job.customerName ?? 'the customer'} will see. {reportSummary(data)}</p>
        <Button type="button" inline disabled={sending} onClick={send}>
          {sending ? 'Sending...' : job.reportEmailedAt ? 'Email the report again' : 'Email the report'}
        </Button>
        <p role="status" className="text-stone-600">
          {job.reportEmailedAt && `Emailed to the customer: ${formatTime(job.reportEmailedAt)}. A new email replaces the old link.`}
        </p>
        <FormError>{problem}</FormError>
      </div>
      <JobReportView report={data} photoPath={(i) => `${path}/photos/${i}`} loadPhoto={api.file} />
    </>
  );
}
