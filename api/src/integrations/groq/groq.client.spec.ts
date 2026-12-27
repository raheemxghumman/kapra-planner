import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import { GroqClient } from './groq.client.js';

const SMART = 'openai/gpt-oss-120b';
const FAST = 'openai/gpt-oss-20b';

const answer = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
const limited = () => new Response('rate limit', { status: 429, headers: { 'retry-after': '20' } });
const badToolCall = () => new Response('{"error":{"code":"tool_use_failed"}}', { status: 400 });

const unreadable = () => new Response('{"error":{"code":"output_parse_failed"}}', { status: 400 });

describe('GroqClient', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const config = { get: () => ['key-1', 'key-2'] } as unknown as ConfigService<
    EnvironmentVariables,
    true
  >;
  const ask = () =>
    new GroqClient(config).chat({ tier: 'smart', messages: [{ role: 'user', content: 'hi' }] });
  const modelsAsked = () =>
    fetchMock.mock.calls.map(
      ([, init]) => (JSON.parse(init!.body as string) as { model: string }).model,
    );

  beforeEach(() => vi.stubGlobal('fetch', fetchMock));
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it('tries every key of the smart model, then answers with the fast model', async () => {
    fetchMock
      .mockResolvedValueOnce(limited())
      .mockResolvedValueOnce(limited())
      .mockResolvedValueOnce(answer('from fast'));

    expect((await ask()).content).toBe('from fast');
    expect(modelsAsked()).toEqual([SMART, SMART, FAST]);
  });

  it('says it is busy when both models are limited on every key', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(limited()));

    await expect(ask()).rejects.toThrow('The AI service is busy');
    expect(modelsAsked()).toEqual([SMART, SMART, FAST, FAST]);
  });

  it('asks again after an invalid tool call and after an unreadable answer', async () => {
    fetchMock
      .mockResolvedValueOnce(badToolCall())
      .mockResolvedValueOnce(unreadable())
      .mockResolvedValueOnce(answer('fixed'));

    expect((await ask()).content).toBe('fixed');
  });

  it('gives up after three invalid answers in a row', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(badToolCall()));

    await expect(ask()).rejects.toThrow('Groq answered 400');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
