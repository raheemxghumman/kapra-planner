import { Logger } from '@nestjs/common';
import type { EmailMessage, EmailSender } from './email.types.js';

const RESEND_URL = 'https://api.resend.com/emails';

/** The plain text inside a minimal HTML page: special characters escaped, line breaks kept. */
export function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return `<div style="font-family:sans-serif;line-height:1.5">${escaped.replace(/\n/g, '<br>')}</div>`;
}

/**
 * Sends email through the Resend HTTP API. Used only when RESEND_API_KEY and EMAIL_FROM are
 * set. A failed email never fails the booking or order that sent it: errors are logged and
 * send() still resolves.
 */
export class ResendEmailSender implements EmailSender {
  private readonly logger = new Logger('Email');

  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs = 10_000,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    try {
      const response = await this.fetchFn(RESEND_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: this.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: textToHtml(message.text),
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        const detail = (await response.text().catch(() => '')).slice(0, 200);
        this.logger.error(`Resend refused "${message.subject}" (${response.status}): ${detail}`);
      }
    } catch (error) {
      this.logger.error(
        `Could not reach Resend for "${message.subject}": ${(error as Error).message}`,
      );
    }
  }
}
