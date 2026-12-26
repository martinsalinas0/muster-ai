export const ROLES = ['owner', 'admin', 'employee', 'contractor', 'customer'] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/** Identity of the caller, taken only from a verified access token. */
export interface AuthContext {
  userId: string;
  companyId: string;
  role: Role;
}
