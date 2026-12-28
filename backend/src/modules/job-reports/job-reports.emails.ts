import { closingLines, privateLink, safeCompanyName } from '../../lib/customer-emails.ts';
import type { EmailMessage } from '../../lib/email.ts';

/** Only the cleaned company name: what was done is behind the link. */
export function jobReportEmail(to: string, companyName: string, token: string): EmailMessage {
  const company = safeCompanyName(companyName);
  return {
    to,
    subject: `Your job report from ${company}`,
    linkText: 'View report',
    text: [
      `${company} finished your job and sent you a report of it.`,
      `To see it, click here:\n${privateLink('job-report', token)}`,
      ...closingLines(company, 'report'),
    ].join('\n\n'),
  };
}
