import Link from 'next/link';
import { placeName } from '@/lib/places';
import { makeAndModel, warrantyText, type Equipment } from '@/lib/equipment';

export function NotInUse() {
  return (
    <span className="inline-block rounded-sm bg-stone-200 px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap text-stone-700">
      No longer in use
    </span>
  );
}

export function EquipmentRows({ items }: { items: Equipment[] }) {
  return (
    <ul aria-label="Equipment" className="border-t-2 border-stone-200">
      {items.map((item) => (
        <li key={item.id} className="border-b border-stone-300">
          <Link
            href={`/equipment/${item.id}`}
            className="block space-y-0.5 px-1 py-3 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700"
          >
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-0 text-lg font-semibold break-words">{item.name}</span>
              {!item.isActive && <NotInUse />}
            </span>
            <EquipmentLine item={item} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** What tells one unit from another. */
export function EquipmentLine({ item }: { item: Equipment }) {
  const parts = [makeAndModel(item), item.serialNumber && `Serial ${item.serialNumber}`, placeName(item.placeLabel), item.location, item.isActive && warrantyText(item)];
  const text = parts.filter(Boolean).join(', ');
  return text ? <span className="block break-words text-stone-600">{text}</span> : null;
}
