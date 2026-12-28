import { expect, it, vi } from 'vitest';
import { updateStyleProfile } from './customer.api';
import { http } from './http';

it('saves a style profile without the fields the API rejects', async () => {
  const put = vi.spyOn(http, 'put').mockResolvedValue({ data: {} });
  const changes = { gender: 'men' as const, styles: ['eastern' as const], sizes: { top: 'M' }, favouriteColours: ['black'], avoidColours: [], budgetMin: 3000, budgetMax: 15000 };
  const saved = { ...changes, id: 'p1', userId: 'u1', createdAt: '2026-12-01', updatedAt: '2026-12-02' };

  await updateStyleProfile(saved);

  expect(put).toHaveBeenCalledWith('/me/style-profile', changes);
});
