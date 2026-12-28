import { env } from '../../config/env.ts';
import type { EmailMessage } from '../../lib/email.ts';

/** Tells an owner or admin that something is wrong on a job. Nothing that was typed; the link needs a login. */
export const problemEmail = (to: string, jobId: string): EmailMessage => ({
  to,
  subject: 'Problem reported on a job',
  linkText: 'View job',
  text: `Someone working on a job reported a problem.\n\nSee it here:\n${env.appUrl}/jobs/${jobId}`,
});
