import { Logger } from '@nestjs/common';
import { ResendEmailSender, textToHtml } from './resend-email.sender.js';

const receipt = {
  to: 'customer@example.com',
  subject: 'Your booking receipt',
  text: 'Booking #12\nTotal: Rs 4,500',
};

describe('ResendEmailSender', () => {
  let fetchFn: ReturnType<typeof vi.fn>;
  let sender: ResendEmailSender;

  beforeEach(() => {
    fetchFn = vi.fn().mockResolvedValue(new Response('{"id":"email-1"}', { status: 200 }));
    sender = new ResendEmailSender(
      're_test_key',
      'Kapra <receipts@kapra.test>',
      fetchFn as typeof fetch,
    );
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  it('posts the email to the Resend API with the key', async () => {
    await sender.send(receipt);
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer re_test_key' });
    expect(JSON.parse(init.body as string)).toEqual({
      from: 'Kapra <receipts@kapra.test>',
      to: ['customer@example.com'],
      subject: 'Your booking receipt',
      text: 'Booking #12\nTotal: Rs 4,500',
      html: textToHtml(receipt.text),
    });
  });

  it('does not throw when Resend refuses the email, and logs why', async () => {
    fetchFn.mockResolvedValue(
      new Response('{"message":"domain is not verified"}', { status: 403 }),
    );
    await expect(sender.send(receipt)).resolves.toBeUndefined();
    expect(Logger.prototype.error).toHaveBeenCalledWith(expect.stringContaining('403'));
    expect(Logger.prototype.error).toHaveBeenCalledWith(
      expect.stringContaining('domain is not verified'),
    );
  });

  it('does not throw when Resend cannot be reached', async () => {
    fetchFn.mockRejectedValue(new TypeError('fetch failed'));
    await expect(sender.send(receipt)).resolves.toBeUndefined();
    expect(Logger.prototype.error).toHaveBeenCalledWith(expect.stringContaining('fetch failed'));
  });

  it('gives up after the timeout instead of holding the booking', async () => {
    sender = new ResendEmailSender('re_test_key', 'x@kapra.test', fetchFn as typeof fetch, 1234);
    await sender.send(receipt);
    expect((fetchFn.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });
});

describe('textToHtml', () => {
  it('escapes HTML and keeps line breaks', () => {
    expect(textToHtml('<b>Ali & Co</b>\n"Done"')).toContain(
      '&lt;b&gt;Ali &amp; Co&lt;/b&gt;<br>&quot;Done&quot;',
    );
  });
});
