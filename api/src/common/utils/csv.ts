type Cell = string | number | null | undefined;

/**
 * One CSV cell. Text with a comma, quote or new line goes in quotes. Text that starts with
 * = + - or @ gets a ' in front, because Excel would run it as a formula ("CSV injection").
 */
function cell(value: Cell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Rows to CSV text. The first character (BOM) tells Excel that the file is UTF-8. */
export function toCsv(header: string[], rows: Cell[][]): string {
  return `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
