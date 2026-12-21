import { Module, type Provider } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import { GmailSmtpMailer } from './gmail-smtp.mailer';
import { DisabledMailer, Mailer, MemoryMailer } from './mailer';

/** What picks the mailer: the validated env values. */
export interface MailConfig {
  NODE_ENV: 'development' | 'test' | 'production';
  SMTP_USER?: string | undefined;
  SMTP_APP_PASSWORD?: string | undefined;
}

/**
 * Gmail when both settings are present, whatever the environment; otherwise production sends
 * nothing (and says so in the logs) and development keeps mail in memory.
 */
export function createMailer(config: MailConfig): Mailer {
  if (config.SMTP_USER !== undefined && config.SMTP_APP_PASSWORD !== undefined) {
    return new GmailSmtpMailer(config.SMTP_USER, config.SMTP_APP_PASSWORD);
  }
  return config.NODE_ENV === 'production' ? new DisabledMailer() : new MemoryMailer();
}

const mailerProvider: Provider = {
  provide: Mailer,
  inject: [AppConfigService],
  useFactory: (config: AppConfigService) =>
    createMailer({
      NODE_ENV: config.get('NODE_ENV'),
      SMTP_USER: config.get('SMTP_USER'),
      SMTP_APP_PASSWORD: config.get('SMTP_APP_PASSWORD'),
    }),
};

@Module({ providers: [mailerProvider], exports: [Mailer] })
export class MailModule {}
