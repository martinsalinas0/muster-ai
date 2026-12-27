import { urgentLabels, type Expiry } from '@/lib/papers';

export function ExpiryBadge({ text, level }: { text: string; level: 'expired' | 'soon' | 'fine' }) {
  const look = { expired: 'bg-red-100 text-red-900', soon: 'bg-orange-100 text-orange-900', fine: 'bg-stone-200 text-stone-700' };
  return <span className={`inline-block rounded-sm px-2.5 py-0.5 text-sm font-semibold ${look[level]}`}>{text}</span>;
}

/** What has run out or soon will. Nothing when all is fine. */
export function ExpiryBadges({ expiries }: { expiries?: Expiry[] }) {
  const labels = urgentLabels(expiries);
  if (labels.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-2 py-1">
      {labels.map((label, i) => (
        <ExpiryBadge key={i} {...label} />
      ))}
    </span>
  );
}
