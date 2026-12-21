import type { Redis } from 'ioredis';
import { IoRedisClient } from './ioredis.client.js';

describe('IoRedisClient', () => {
  let pipeline: {
    getbit: ReturnType<typeof vi.fn>;
    setbit: ReturnType<typeof vi.fn>;
    exec: ReturnType<typeof vi.fn>;
  };
  let redis: {
    on: ReturnType<typeof vi.fn>;
    pipeline: () => typeof pipeline;
    set: ReturnType<typeof vi.fn>;
  };
  let client: IoRedisClient;

  beforeEach(() => {
    pipeline = { getbit: vi.fn(), setbit: vi.fn(), exec: vi.fn() };
    redis = { on: vi.fn(), pipeline: () => pipeline, set: vi.fn() };
    client = new IoRedisClient(redis as unknown as Redis);
  });

  it('listens for connection errors so a lost Redis cannot crash the API', () => {
    expect(redis.on).toHaveBeenCalledWith('error', expect.any(Function));
  });

  it('reads every bit in one round trip', async () => {
    pipeline.exec.mockResolvedValue([
      [null, 1],
      [null, 0],
    ]);
    await expect(client.getBits('bloom', [7, 42])).resolves.toEqual([1, 0]);
    expect(pipeline.getbit.mock.calls).toEqual([
      ['bloom', 7],
      ['bloom', 42],
    ]);
    expect(pipeline.exec).toHaveBeenCalledTimes(1);
  });

  it('sets every bit to 1', async () => {
    pipeline.exec.mockResolvedValue([[null, 0]]);
    await client.setBits('bloom', [9]);
    expect(pipeline.setbit).toHaveBeenCalledWith('bloom', 9, 1);
  });

  it('rejects when Redis reports an error, so callers can fall back', async () => {
    pipeline.exec.mockResolvedValue([[new Error('Connection is closed'), null]]);
    await expect(client.getBits('bloom', [1])).rejects.toThrow('Connection is closed');
    await expect(client.setBits('bloom', [1])).rejects.toThrow('Connection is closed');
  });

  it('sets an expiry only when one is given', async () => {
    await client.set('a', '1', 60);
    await client.set('b', '2');
    expect(redis.set.mock.calls).toEqual([
      ['a', '1', 'EX', 60],
      ['b', '2'],
    ]);
  });
});
