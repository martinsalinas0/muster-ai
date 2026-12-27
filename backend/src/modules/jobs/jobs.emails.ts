import { safeCompanyName, sentByMuster } from '../../lib/customer-emails.ts';
import type { EmailMessage } from '../../lib/email.ts';

export type VisitNews = 'booked' | 'moved' | 'cancelled';

/** Such as "Thursday, January 14, 2027, 9:00 AM to 11:00 AM CST", in the given time zone. */
export function visitTime(start: Date, end: Date | null, timeZone: string): string {
  // Some versions put a narrow space before AM, which old mail programs show badly.
  const text = (at: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', { ...options, timeZone }).format(at).replace(/\s/g, ' ');
  const day = (at: Date) => text(at, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const time = (at: Date) => text(at, { hour: 'numeric', minute: '2-digit' });
  const timeWithZone = (at: Date) => text(at, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  if (!end || end.getTime() === start.getTime()) return `${day(start)}, ${timeWithZone(start)}`;
  const until = day(end) === day(start) ? timeWithZone(end) : `${day(end)}, ${timeWithZone(end)}`;
  return `${day(start)}, ${time(start)} to ${until}`;
}

const NEWS: Record<VisitNews, { subject: (company: string) => string; line: (company: string) => string }> = {
  booked: {
    subject: (company) => `Your visit from ${company}`,
    line: (company) => `Your visit from ${company} is booked for:`,
  },
  moved: {
    subject: (company) => `New time for your visit from ${company}`,
    line: (company) => `Your visit from ${company} has moved. The new time is:`,
  },
  cancelled: {
    subject: (company) => `Your visit from ${company} is cancelled`,
    line: (company) => `This visit from ${company} is cancelled:`,
  },
};

/** Only the time and the cleaned company name: never other typed text. */
export function visitEmail(to: string, companyName: string, news: VisitNews, when: string): EmailMessage {
  const company = safeCompanyName(companyName);
  const { subject, line } = NEWS[news];
  return { to, subject: subject(company), text: [`${line(company)}\n${when}`, sentByMuster(company)].join('\n\n') };
}

export function onTheWayEmail(to: string, companyName: string): EmailMessage {
  const company = safeCompanyName(companyName);
  return {
    to,
    subject: `${company} is on the way`,
    text: [`${company} is on the way to you now.`, sentByMuster(company)].join('\n\n'),
  };
}
