import type { User } from './api';

/** Trusted with money and with deleting records. */
export const isManager = (user: User) => user.role === 'owner' || user.role === 'admin';

export const isStaff = (user: User) => isManager(user) || user.role === 'employee';

/** Owners and admins see all invoices and quotes, and customers their own. */
export const seesInvoices = (user: User) => isManager(user) || user.role === 'customer';
