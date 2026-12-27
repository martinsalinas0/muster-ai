import { companyStatusNames, isExpired, type CompanyRequest, type CompanyStatus } from '@/lib/company-requests';

const colors: Record<CompanyStatus, string> = {
  new: 'bg-orange-100 text-orange-900',
  invited: 'bg-charcoal text-white',
  joined: 'bg-green-100 text-green-900',
  declined: 'bg-stone-200 text-stone-700',
};

export function CompanyRequestBadge({ request }: { request: Pick<CompanyRequest, 'status' | 'inviteExpiresAt'> }) {
  const expired = isExpired(request);
  return (
    <span
      className={`inline-block rounded-sm px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${
        expired ? colors.declined : colors[request.status]
      }`}
    >
      {expired ? 'Link expired' : companyStatusNames[request.status]}
    </span>
  );
}
