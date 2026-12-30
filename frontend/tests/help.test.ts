import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { User } from '../src/lib/api';
import { helpFor } from '../src/lib/help';
import { LEGAL_PAGES } from '../src/lib/site';

const as = (role: User['role']): User => ({ id: 'u', companyId: 'c', email: 'u@example.test', name: 'U', firstName: 'U', lastName: null, role });
const ROLES = ['owner', 'admin', 'employee', 'contractor', 'customer'] as const;
const topics = (role: User['role']) => helpFor(as(role)).flatMap((group) => group.topics);

describe('help', () => {
  it.each(ROLES)('links an %s only to pages that exist, and asks nothing twice', (role) => {
    const pages: Record<string, string> = { '/employees': '/[kind]' };
    for (const { link } of topics(role)) {
      if (link) expect(existsSync(`src/app/(app)${pages[link.href] ?? link.href}/page.tsx`), link.href).toBe(true);
    }
    const questions = topics(role).map(({ question }) => question);
    expect(new Set(questions).size).toBe(questions.length);
    expect(questions).toContain('How do I put Muster on my phone?');
  });

  it('keeps logins to owners, and money to those who see it', () => {
    const text = (role: User['role']) => JSON.stringify(topics(role));
    expect(text('owner')).toContain('Give them a login');
    expect(text('admin')).not.toContain('Give them a login');
    for (const role of ['employee', 'contractor', 'customer'] as const) {
      expect(text(role)).not.toMatch(/contractor-pay|\/permissions|Email invoice|reports/);
    }
    // Customers never learn about problems, and contractors never about invoices.
    expect(text('customer')).not.toMatch(/problem/i);
    expect(text('contractor')).not.toMatch(/invoice|quote/i);
  });
});

it('has the pages at the bottom of the public site', () => {
  for (const { href } of LEGAL_PAGES) expect(existsSync(`src/app/(site)${href}/page.tsx`)).toBe(true);
});
