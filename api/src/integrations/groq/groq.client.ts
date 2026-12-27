import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import { AllKeysExhaustedError, KeyPool } from '../key-pool/key-pool.js';
import type { ChatMessage, ChatRequest, LlmClient, ModelTier } from '../llm/llm.types.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

/** Groq retired Llama 3.3; gpt-oss models support tool calling (see docs/spikes.md). */
const MODELS: Record<ModelTier, string> = {
  smart: 'openai/gpt-oss-120b',
  fast: 'openai/gpt-oss-20b',
};

const REQUEST_TIMEOUT_MS = 45_000;

/** How often one question is asked again after an invalid answer. */
const MAX_RETRIES = 2;

class GroqHttpError extends Error {
  /** The model wrote an invalid tool call or unreadable text. Asking again normally works. */
  readonly badToolCall: boolean;

  constructor(
    readonly status: number,
    readonly retryAfterSeconds: number | undefined,
    body: string,
  ) {
    super(`Groq answered ${status}: ${body.slice(0, 300)}`);
    this.badToolCall = status === 400 && /tool_use_failed|output_parse_failed/.test(body);
  }
}

/** Calls Groq's OpenAI-compatible chat API, rotating keys when one hits its rate limit. */
@Injectable()
export class GroqClient implements LlmClient {
  private readonly logger = new Logger(GroqClient.name);
  /** Groq counts limits per key and per model, so each model has its own pool. */
  private readonly pools: Record<ModelTier, KeyPool>;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    const keys = config.get('GROQ_API_KEYS', { infer: true });
    this.pools = { smart: this.createPool('smart', keys), fast: this.createPool('fast', keys) };
  }

  private createPool(tier: ModelTier, keys: string[]): KeyPool {
    return new KeyPool({
      name: `Groq ${tier}`,
      keys,
      isQuotaError: (error) => error instanceof GroqHttpError && error.status === 429,
      retryAfterMs: (error) =>
        error instanceof GroqHttpError && error.retryAfterSeconds
          ? error.retryAfterSeconds * 1000
          : undefined,
    });
  }

  /** When every key is resting for the smart model, the fast model answers instead. */
  async chat(request: ChatRequest): Promise<ChatMessage> {
    const tiers: ModelTier[] = request.tier === 'smart' ? ['smart', 'fast'] : ['fast'];
    for (const tier of tiers) {
      try {
        return await this.askWithRetry(tier, request);
      } catch (error) {
        if (!(error instanceof AllKeysExhaustedError)) throw error;
        this.logger.warn(error.message);
      }
    }
    throw new ServiceUnavailableException(
      'The AI service is busy right now. Please try again in a minute.',
    );
  }

  private async askWithRetry(tier: ModelTier, request: ChatRequest): Promise<ChatMessage> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.ask(tier, request);
      } catch (error) {
        const canRetry = error instanceof GroqHttpError && error.badToolCall;
        if (!canRetry || attempt >= MAX_RETRIES) throw error;
      }
    }
  }

  private ask(tier: ModelTier, request: ChatRequest): Promise<ChatMessage> {
    const body = {
      model: MODELS[tier],
      messages: request.messages,
      tools: request.tools,
      tool_choice: request.mustCall
        ? { type: 'function', function: { name: request.mustCall } }
        : undefined,
      // A forced call only writes down the result; long reasoning would cut the answer short.
      reasoning_effort: request.mustCall ? 'low' : undefined,
      response_format: request.json ? { type: 'json_object' } : undefined,
      temperature: request.temperature ?? 0.3,
      max_completion_tokens: request.maxTokens ?? 2_000,
    };

    return this.pools[tier].run(async (apiKey) => {
      const response = await fetch(GROQ_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        const retryAfter = Number(response.headers.get('retry-after'));
        throw new GroqHttpError(
          response.status,
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
          await response.text(),
        );
      }
      const data = (await response.json()) as { choices: { message: ChatMessage }[] };
      return data.choices[0].message;
    });
  }
}
