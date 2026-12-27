/** Written as it is, such as an amount. Only for values the server works out. */
export interface Plain {
  plain: string;
}
export type Cell = string | number | null | Plain;

/** Cents as dollars without a sign or commas, so a spreadsheet can add them up. */
export const money = (cents: number): Plain => ({ plain: (cents / 100).toFixed(2) });

function write(cell: Cell): string {
  if (cell === null) return '';
  if (typeof cell === 'number') return String(cell);
  if (typeof cell === 'object') return cell.plain;
  // A spreadsheet runs text that starts like this as a formula, and people choose
  // their own names. The quote mark in front makes it text.
  const safe = /^\s*[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** A CSV file. It starts with a byte order mark, without which Excel garbles accents. */
export const toCsv = (rows: readonly (readonly Cell[])[]): string =>
  `\uFEFF${rows.map((row) => `${row.map(write).join(',')}\r\n`).join('')}`;
