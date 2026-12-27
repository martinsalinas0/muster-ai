import { env } from '../../config/env.ts';
import type { EmailMessage } from '../../lib/email.ts';

/** Tells an owner or admin that a request came in. Nothing the person typed; the link needs a login. */
export const newRequestEmail = (to: string, id: string): EmailMessage => ({
  to,
  subject: 'New work request',
  linkText: 'View request',
  text: `Someone asked your company for work.\n\nSee it here:\n${env.appUrl}/requests/${id}`,
});
