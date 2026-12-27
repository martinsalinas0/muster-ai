import type { PlanId } from './plans';

export const COMPANY_STATUSES = ['new', 'invited', 'joined', 'declined'] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

export const companyStatusNames: Record<CompanyStatus, string> = {
  new: 'New',
  invited: 'Invited',
  joined: 'Joined',
  declined: 'Declined',
};

/** About how many people work there. The API takes the first of each pair. */
export const teamSizeNames = {
  '1': 'Just me',
  '2-5': '2 to 5 people',
  '6-20': '6 to 20 people',
  '21-50': '21 to 50 people',
  '51+': 'More than 50 people',
};

/** A company that asked to use Muster, or was invited. Only operators see these. */
export interface CompanyRequest {
  id: string;
  email: string;
  /** False when they were invited without asking, so nothing else is known. */
  fromForm: boolean;
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
  phone: string | null;
  trade: string | null;
  teamSize: keyof typeof teamSizeNames | null;
  /** The one they are interested in. */
  plan: PlanId | null;
  message: string | null;
  status: CompanyStatus;
  invitedAt: string | null;
  inviteExpiresAt: string | null;
  hasLogin: boolean;
  createdAt: string;
}

/** What an invitation's link opens. */
export type Invitation = Pick<CompanyRequest, 'email' | 'firstName' | 'lastName' | 'companyName'>;

export const isExpired = ({ status, inviteExpiresAt }: Pick<CompanyRequest, 'status' | 'inviteExpiresAt'>, now = Date.now()) =>
  status === 'invited' && inviteExpiresAt !== null && Date.parse(inviteExpiresAt) <= now;

export interface CompanyFilters {
  status: CompanyStatus | '';
  page: number;
}

/** Reads the filters from a page address, ignoring anything that makes no sense. */
export function readCompanyFilters(params: { get(name: string): string | null }): CompanyFilters {
  const page = params.get('page') ?? '';
  const status = params.get('status') as CompanyStatus | null;
  return {
    status: status && COMPANY_STATUSES.includes(status) ? status : '',
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

/** The address of the list with these filters: the same on the page and in the API. */
export function companyRequestsHref({ status = '', page = 1 }: Partial<CompanyFilters>): string {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (page > 1) params.set('page', String(page));
  return `/company-requests${params.size > 0 ? `?${params}` : ''}`;
}

const tidy = (text: string | undefined) => (text ?? '').replaceAll('\r\n', '\n').trim();

/** Turns the public form into an API request, or into messages by field. */
export function readAccessRequest(
  submitted: Record<string, string>,
): { body: Record<string, string | null> } | { errors: Record<string, string> } {
  const text = (name: string) => tidy(submitted[name]);
  const errors: Record<string, string> = {};
  if (!text('firstName')) errors.firstName = 'Enter your first name';
  if (!text('lastName')) errors.lastName = 'Enter your last name';
  if (!text('companyName')) errors.companyName = 'Enter the name of your company';
  if (!text('email')) errors.email = 'Enter your email';
  if (Object.keys(errors).length > 0) return { errors };
  const names = ['firstName', 'lastName', 'companyName', 'email', 'phone', 'trade', 'message', 'website'];
  return { body: { ...Object.fromEntries(names.map((name) => [name, text(name)])), teamSize: text('teamSize') || null, plan: text('plan') || null } };
}
