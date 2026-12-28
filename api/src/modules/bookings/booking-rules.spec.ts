import { ProductCategory as P } from '../catalogue/catalogue.enums.js';
import { ServiceType as S } from '../tailors/tailors.enums.js';
import { appointmentProblem, dueDate, lookProblem } from './booking-rules.js';

describe('lookProblem', () => {
  it('refuses to stitch a ready-made shirt and trousers', () => {
    expect(lookProblem(S.Stitching, [P.Top, P.Trousers])).toContain('ready-made');
    expect(lookProblem(S.Bridal, [P.Dress])).toContain('ready-made');
  });

  it('lets a ready-made look be altered', () => {
    expect(lookProblem(S.Alteration, [P.Top, P.Trousers, P.Shoes])).toBeNull();
  });

  it('stitches a look with unstitched fabric in it, also with shoes and a shawl', () => {
    expect(lookProblem(S.Stitching, [P.Unstitched, P.Shoes, P.Shawl])).toBeNull();
    expect(lookProblem(S.Bridal, [P.Unstitched])).toBeNull();
  });

  it('refuses to alter loose fabric', () => {
    expect(lookProblem(S.Alteration, [P.Unstitched, P.Bag])).toContain('nothing to alter');
  });

  it('refuses a look of only shoes, bags or jewellery for every service', () => {
    for (const service of Object.values(S)) {
      expect(lookProblem(service, [P.Shoes, P.Jewellery])).toContain('cannot work on');
    }
  });

  it('allows a booking without a look: the customer brings the fabric or the clothes', () => {
    for (const service of Object.values(S)) expect(lookProblem(service, [])).toBeNull();
  });
});

describe('appointmentProblem', () => {
  const now = new Date('2026-12-28T06:00:00Z'); // 11 am in Pakistan

  it('accepts daytime in Pakistan', () => {
    expect(appointmentProblem(new Date('2026-12-29T10:00:00+05:00'), now)).toBeNull();
    expect(appointmentProblem(new Date('2026-12-29T20:00:00+05:00'), now)).toBeNull();
  });

  it('refuses the middle of the night', () => {
    expect(appointmentProblem(new Date('2026-12-30T03:00:00+05:00'), now)).toContain('9 am');
    expect(appointmentProblem(new Date('2026-12-29T20:30:00+05:00'), now)).toContain('9 am');
  });

  it('refuses the past, today, too far ahead and an invalid date', () => {
    for (const date of [
      '2026-12-20T06:00:00Z',
      '2026-12-28T09:00:00Z',
      '2027-04-01T06:00:00Z',
      'x',
    ])
      expect(appointmentProblem(new Date(date), now)).toContain('Pick a date');
  });
});

describe('dueDate', () => {
  const now = new Date('2026-12-28T06:00:00Z');

  it('counts from the drop-off, when the tailor has the fabric', () => {
    expect(dueDate(new Date('2027-01-10T10:00:00+05:00'), 7, now)).toBe('2027-01-17');
  });

  it('counts from today when the drop-off has already happened', () => {
    expect(dueDate(new Date('2026-12-27T10:00:00+05:00'), 7, now)).toBe('2027-01-04');
  });
});
