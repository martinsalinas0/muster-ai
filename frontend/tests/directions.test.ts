import { expect, it } from 'vitest';
import { directionsHref } from '../src/lib/directions';
import { statementPath } from '../src/lib/statements';

it('opens the maps app of the device', () => {
  const address = '1 Main St & Oak\nAustin, TX';
  expect(directionsHref(address, 'iPhone')).toBe('https://maps.apple.com/?daddr=1+Main+St+%26+Oak+Austin%2C+TX');
  expect(directionsHref(address, 'Android')).toBe('https://www.google.com/maps/dir/?api=1&destination=1+Main+St+%26+Oak+Austin%2C+TX');
});

it('asks for a statement in the time zone of the device', () => {
  expect(statementPath('c', 'America/Chicago')).toBe('/customers/c/statement?timeZone=America%2FChicago');
});
