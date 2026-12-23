import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConsoleEmailSender } from './console-email.sender.js';
import { EMAIL_SENDER, type EmailSender } from './email.types.js';
import { ResendEmailSender } from './resend-email.sender.js';

/** Resend when both RESEND_API_KEY and EMAIL_FROM are set, otherwise the console logger. */
export function createEmailSender(config: Pick<ConfigService, 'get'>): EmailSender {
  const apiKey = config.get<string>('RESEND_API_KEY');
  const from = config.get<string>('EMAIL_FROM');
  return apiKey && from ? new ResendEmailSender(apiKey, from) : new ConsoleEmailSender();
}

/** Binds EMAIL_SENDER. Bookings and orders only see the EmailSender interface. */
@Global()
@Module({
  providers: [{ provide: EMAIL_SENDER, inject: [ConfigService], useFactory: createEmailSender }],
  exports: [EMAIL_SENDER],
})
export class EmailModule {}
