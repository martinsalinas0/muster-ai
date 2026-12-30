import { env } from '../../config/env.ts';
import type { EmailMessage } from '../../lib/email.ts';

// Company and person names are left out on purpose: anyone can register with
// any name, and these emails must not carry text chosen by a stranger.

export const RESET_LINK_TTL_MINUTES = 60;

export function resetLinkEmail(to: string, token: string): EmailMessage {
  // After "#", the token is never sent to a server or saved in its logs.
  const link = `${env.appUrl}/reset-password#token=${token}`;
  return {
    to,
    subject: 'Reset your Muster password',
    text: [
      'A password reset was requested for your Muster account.',
      `Choose a new password here:\n${link}`,
      `The link works once and expires in ${RESET_LINK_TTL_MINUTES} minutes.`,
      'If you did not expect this, you can ignore this email. Your password has not changed.',
    ].join('\n\n'),
  };
}

export const EMAIL_LINK_TTL_MINUTES = 60;

/** Sent to the new address, which only becomes the login once this link is used. */
export function confirmEmailEmail(to: string, token: string): EmailMessage {
  const link = `${env.appUrl}/confirm-email#token=${token}`;
  return {
    to,
    subject: 'Confirm your Muster login email',
    text: [
      'Someone asked to log in to Muster with this email address.',
      `Confirm it with your Muster password here:\n${link}`,
      `The link works once and expires in ${EMAIL_LINK_TTL_MINUTES} minutes.`,
      'If this was not you, you can ignore this email. Nothing changes without the password.',
    ].join('\n\n'),
  };
}

export type ChangedBy = 'self' | 'owner';

export function passwordChangedEmail(to: string, by: ChangedBy): EmailMessage {
  return {
    to,
    subject: 'Your Muster password was changed',
    text: [
      by === 'owner'
        ? "Your company's owner set a new password for your Muster account. Ask them for it, or reset it yourself."
        : 'The password of your Muster account was changed.',
      `If this was not expected, reset your password here:\n${env.appUrl}/forgot-password`,
    ].join('\n\n'),
  };
}

/** Sent to the old address, which can no longer be used to log in. */
export function emailChangedEmail(to: string, by: ChangedBy): EmailMessage {
  return {
    to,
    subject: 'Your Muster login email was changed',
    text: [
      by === 'owner'
        ? "Your company's owner changed the email address of your Muster login."
        : 'The email address of your Muster login was changed.',
      'This address can no longer be used to log in. If this was not expected, contact your company.',
    ].join('\n\n'),
  };
}
