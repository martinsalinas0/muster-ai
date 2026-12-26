import { invoiceStatusNames, shownStatus, type Invoice, type ShownStatus } from '@/lib/invoices';

const colors: Record<ShownStatus, string> = {
  draft: 'bg-orange-100 text-orange-900',
  sent: 'bg-sky-100 text-sky-900',
  overdue: 'bg-red-700 text-white',
  paid: 'bg-green-100 text-green-900',
  void: 'bg-stone-200 text-stone-700',
};

export function InvoiceBadge({ invoice }: { invoice: Pick<Invoice, 'status' | 'dueOn'> }) {
  const status = shownStatus(invoice);
  return (
    <span className={`inline-block rounded-sm px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${colors[status]}`}>
      {invoiceStatusNames[status]}
    </span>
  );
}
