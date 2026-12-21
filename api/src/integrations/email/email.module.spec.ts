import { ConsoleEmailSender } from './console-email.sender.js';
import { createEmailSender } from './email.module.js';
import { ResendEmailSender } from './resend-email.sender.js';

const config = (values: Record<string, string>) => ({ get: (key: string) => values[key] });

describe('createEmailSender', () => {
  it('uses Resend when the key and the sender address are both set', () => {
    const sender = createEmailSender(
      config({ RESEND_API_KEY: 're_test_key', EMAIL_FROM: 'receipts@kapra.test' }),
    );
    expect(sender).toBeInstanceOf(ResendEmailSender);
  });

  it('keeps the console sender when either one is missing', () => {
    expect(createEmailSender(config({}))).toBeInstanceOf(ConsoleEmailSender);
    expect(
      createEmailSender(config({ RESEND_API_KEY: 're_test_key', EMAIL_FROM: '' })),
    ).toBeInstanceOf(ConsoleEmailSender);
    expect(createEmailSender(config({ EMAIL_FROM: 'receipts@kapra.test' }))).toBeInstanceOf(
      ConsoleEmailSender,
    );
  });
});
