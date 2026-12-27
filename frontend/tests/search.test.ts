import { expect, it } from 'vitest';
import { searchKinds, searchPath } from '../src/lib/search';

it('keeps special characters in what is searched', () => {
  const text = '50% & "oak" #2';
  expect(new URL(searchPath(text), 'https://m.test').searchParams.get('search')).toBe(text);
  for (const [kind, { all }] of Object.entries(searchKinds)) {
    const url = new URL(all(text), 'https://m.test');
    expect([url.pathname, url.searchParams.get('search')]).toEqual([`/${kind}`, text]);
  }
});
