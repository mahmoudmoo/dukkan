/** One plain-text email. Dukkan sends only short transactional mail (forgot password). */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends email. Production uses Gmail over SMTP when its two settings are present; local
 * development and every test use `MemoryMailer`, so no test ever reaches a mail server.
 */
export abstract class Mailer {
  /** Whether this mailer can deliver anything; `false` means requests go nowhere. */
  abstract readonly enabled: boolean;

  /** @throws Error when the mail server refuses or cannot be reached. */
  abstract send(message: MailMessage): Promise<void>;
}

/** Keeps sent mail in memory: local development reads the link from it, tests assert on it. */
export class MemoryMailer extends Mailer {
  readonly enabled = true;
  readonly sent: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }
}

/** Production without Gmail settings: nothing is sent, and the caller logs that. */
export class DisabledMailer extends Mailer {
  readonly enabled = false;

  send(): Promise<void> {
    return Promise.resolve();
  }
}
