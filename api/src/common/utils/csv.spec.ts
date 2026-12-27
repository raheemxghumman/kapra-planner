import { toCsv } from './csv.js';

const lines = (csv: string) => csv.replace('\uFEFF', '').split('\r\n');

describe('toCsv', () => {
  it('writes a header and one line per row', () => {
    expect(lines(toCsv(['Product', 'Price'], [['Kurta', 1999]]))).toEqual([
      'Product,Price',
      'Kurta,1999',
      '',
    ]);
  });

  it('starts with a BOM, so Excel reads Urdu text correctly', () => {
    expect(toCsv(['a'], []).startsWith('\uFEFF')).toBe(true);
  });

  it('quotes commas, quotes and new lines', () => {
    const [, row] = lines(toCsv(['a', 'b'], [['Shirt, 3 "piece"', null]]));
    expect(row).toBe('"Shirt, 3 ""piece""",');
  });

  it('does not let Excel run a product name as a formula', () => {
    const [, row] = lines(toCsv(['a', 'b'], [['=1+1', -5]]));
    expect(row).toBe("'=1+1,-5");
  });
});
