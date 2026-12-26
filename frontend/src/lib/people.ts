/** A customer, employee, or contractor, as the lists return them. */
export interface Person {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  jobTitle?: string | null;
  trade?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
}

/** Tells apart people with the same name. */
export const personDetail = (p: Person) => p.jobTitle || p.trade || p.phone || p.email || null;

/** A customer's address on one line, or an empty string. */
export function addressOf(p: Person): string {
  const region = [p.state, p.postalCode].filter(Boolean).join(' ');
  return [p.addressLine1, p.addressLine2, p.city, region].filter(Boolean).join(', ');
}
