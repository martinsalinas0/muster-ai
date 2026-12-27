import { env } from '../../config/env.ts';
import type { EmailMessage } from '../../lib/email.ts';

// Neither email holds anything the person typed: anyone can fill in the form.

export const INVITE_TTL_DAYS = 7;

/** After "#", the token is never sent to a server or saved in its logs. */
export const inviteLink = (token: string) => `${env.appUrl}/signup#token=${token}`;

export const inviteEmail = (to: string, token: string): EmailMessage => ({
  to,
  subject: 'Set up your company on Muster',
  text: [
    'You are invited to use Muster for your company.',
    `Set up your company here:\n${inviteLink(token)}`,
    `The link works once and expires in ${INVITE_TTL_DAYS} days.`,
    'If you did not ask for this, you can ignore this email.',
  ].join('\n\n'),
});

/** Tells an operator that a company asked for access. The link needs their login. */
export const accessRequestEmail = (to: string, id: string): EmailMessage => ({
  to,
  subject: 'A company asked to use Muster',
  linkText: 'View request',
  text: `A company asked to use Muster.\n\nSee it here:\n${env.appUrl}/company-requests/${id}`,
});
