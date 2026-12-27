import { requestStatusNames, type RequestStatus } from '@/lib/work-requests';

const colors: Record<RequestStatus, string> = {
  new: 'bg-orange-100 text-orange-900',
  accepted: 'bg-green-100 text-green-900',
  declined: 'bg-stone-200 text-stone-700',
};

/** To the customer, a new request is one they wait for. */
export function RequestBadge({ status, own }: { status: RequestStatus; own?: boolean }) {
  return (
    <span className={`inline-block rounded-sm px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${colors[status]}`}>
      {own && status === 'new' ? 'Waiting' : requestStatusNames[status]}
    </span>
  );
}
