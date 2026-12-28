import { describe, expect, it } from 'vitest';
import { lookProblem, tailorLink } from './garments';
import { formatTime, nextDays, pakistanTime } from './time';

describe('tailorLink', () => {
  it('sends ready-made clothes to alterations only', () => {
    expect(tailorLink([{ category: 'top', gender: 'men' }, { category: 'trousers', gender: 'men' }], 'outfit=1')).toEqual({ label: 'Get it altered', to: '/tailors?outfit=1&speciality=alterations' });
  });
  it("sends men's fabric to men's tailors", () => {
    expect(tailorLink([{ category: 'unstitched', gender: 'men' }])).toEqual({ label: 'Get it stitched', to: '/tailors?speciality=men_eastern' });
  });
  it('offers no tailor for shoes', () => {
    expect(tailorLink([{ category: 'shoes', gender: 'women' }])).toBeNull();
  });
});

describe('lookProblem', () => {
  it('blocks stitching for ready-made and altering for fabric', () => {
    expect(lookProblem('stitching', ['top', 'trousers'])).toContain('ready-made');
    expect(lookProblem('alteration', ['top', 'trousers'])).toBeNull();
    expect(lookProblem('alteration', ['unstitched'])).toContain('unstitched fabric');
    expect(lookProblem('stitching', [])).toBeNull();
  });
});

describe('Pakistan time', () => {
  it('is the same on every computer', () => {
    expect(pakistanTime('2026-12-29', 10).toISOString()).toBe('2026-12-29T05:00:00.000Z');
    expect(formatTime('2026-12-29T05:00:00Z')).toMatch(/10:00/);
    expect(nextDays(2, Date.parse('2026-12-28T20:00:00Z'))).toEqual(['2026-12-30', '2026-12-31']);
  });
});
