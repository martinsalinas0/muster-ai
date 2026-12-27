import { inviteLink } from '../modules/company-requests/company-requests.emails.ts';
import { findOrInsert } from '../modules/company-requests/company-requests.repo.ts';
import { issueInvitation } from '../modules/company-requests/company-requests.service.ts';
import type { Queryable } from './pool.ts';

/**
 * Chooses who runs Muster: who sees and answers the companies asking to join.
 *
 *   npm run operator -- owner@example.com            gives an owner's login the page
 *   npm run operator -- owner@example.com --remove   takes it away
 *
 * There is no other way to do it. While there are no companies at all, it makes
 * the link for the first one, since nobody could send that invitation.
 */
export async function setOperator(db: Queryable, email: string, on: boolean): Promise<string> {
  const { rows } = await db.query<{ id: string; role: string }>('SELECT id, role FROM users WHERE lower(email) = lower($1)', [email]);
  const user = rows[0];
  if (user) {
    if (on && user.role !== 'owner') throw new Error('Only the owner of a company can be an operator.');
    await db.query('UPDATE users SET is_operator = $2 WHERE id = $1', [user.id, on]);
    return on ? 'Done. Reload Muster to see Company requests in the menu.' : 'Done. This login is no longer an operator.';
  }
  const companies = await db.query('SELECT 1 FROM companies LIMIT 1');
  if (!on || companies.rows.length > 0) throw new Error('No login has this email.');
  const token = await issueInvitation(db, await findOrInsert(db, email));
  return `There are no companies yet. Set up the first one here, then run this again:\n${inviteLink(token)}`;
}

if (import.meta.main) {
  const { pool, withTransaction } = await import('./pool.ts');
  const { emailSchema } = await import('../modules/auth/auth.schemas.ts');
  try {
    const args = process.argv.slice(2);
    const email = emailSchema.safeParse(args.find((arg) => !arg.startsWith('--')));
    if (!email.success || args.some((arg) => arg.startsWith('--') && arg !== '--remove')) {
      throw new Error('Usage: npm run operator -- <login email> [--remove]');
    }
    console.log(await withTransaction((client) => setOperator(client, email.data, !args.includes('--remove'))));
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
