import { createTransport, type Transporter } from 'nodemailer';

import { type MailMessage, Mailer } from './mailer';

/** Gmail's SMTP server over implicit TLS. App passwords work here; normal passwords do not. */
export const GMAIL_SMTP = { host: 'smtp.gmail.com', port: 465, secure: true } as const;
/** A reset email that has not left within this long is abandoned; the shopper can ask again. */
export const GMAIL_SMTP_TIMEOUT_MS = 10_000;

/**
 * Sends from the owner's Gmail account with an app password. The password lives only in the
 * transport's auth options, never in a log line or an error message.
 */
export class GmailSmtpMailer extends Mailer {
  readonly enabled = true;
  private readonly transport: Transporter;

  constructor(
    private readonly user: string,
    appPassword: string,
    transport?: Transporter,
  ) {
    super();
    this.transport =
      transport ??
      createTransport({
        ...GMAIL_SMTP,
        auth: { user, pass: appPassword },
        connectionTimeout: GMAIL_SMTP_TIMEOUT_MS,
        greetingTimeout: GMAIL_SMTP_TIMEOUT_MS,
        socketTimeout: GMAIL_SMTP_TIMEOUT_MS,
      });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({
      from: { name: 'Dukkan', address: this.user },
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }
}
