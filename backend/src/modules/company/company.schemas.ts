import { z } from 'zod';
import { nonEmpty, optionalEmail, optionalText, requiredName } from '../../lib/validation.ts';

const PREFIX = 'data:image/png;base64,';
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_SIDE = 1000;

/** True for a real PNG of a sensible size. The frontend shrinks logos before sending them. */
function isSmallPng(url: string): boolean {
  if (!url.startsWith(PREFIX)) return false;
  const base64 = url.slice(PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false;
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(SIGNATURE) || bytes.toString('latin1', 12, 16) !== 'IHDR') return false;
  const [width, height] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  return width > 0 && height > 0 && width <= MAX_SIDE && height <= MAX_SIDE;
}

export const updateCompanySchema = z
  .strictObject({
    name: requiredName.optional(),
    address: optionalText(300),
    phone: optionalText(50),
    email: optionalEmail,
    logo: z.string().max(90_000, 'The logo is too large').refine(isSmallPng, 'Must be a small PNG image').nullable().optional(),
    emailAdminsOnQuoteAnswer: z.boolean().optional(),
  })
  .refine(nonEmpty, 'At least one field is required');

export type UpdateCompanyInput = z.output<typeof updateCompanySchema>;
