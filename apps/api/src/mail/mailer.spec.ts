import { type Transporter } from 'nodemailer';

import { GMAIL_SMTP, GmailSmtpMailer } from './gmail-smtp.mailer';
import { createMailer } from './mail.module';
import { DisabledMailer, MemoryMailer } from './mailer';

const MESSAGE = { to: 'mona@dukkan.test', subject: 'Hi', text: 'Body' };

describe('createMailer', () => {
  it('uses Gmail when both settings are present', () => {
    const mailer = createMailer({
      NODE_ENV: 'production',
      SMTP_USER: 'owner@gmail.com',
      SMTP_APP_PASSWORD: 'not-a-real-app-password',
    });
    expect(mailer).toBeInstanceOf(GmailSmtpMailer);
    expect(mailer.enabled).toBe(true);
  });

  it('sends nothing in production without them', async () => {
    const mailer = createMailer({ NODE_ENV: 'production', SMTP_USER: 'owner@gmail.com' });
    expect(mailer).toBeInstanceOf(DisabledMailer);
    expect(mailer.enabled).toBe(false);
    await expect(mailer.send(MESSAGE)).resolves.toBeUndefined();
  });

  it('keeps mail in memory in development', async () => {
    const mailer = createMailer({ NODE_ENV: 'development' });
    if (!(mailer instanceof MemoryMailer)) throw new Error('expected the memory mailer');
    await mailer.send(MESSAGE);
    expect(mailer.sent).toEqual([MESSAGE]);
  });
});

describe('GmailSmtpMailer', () => {
  it('sends a plain-text mail from the Gmail account through the given transport', async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    const mailer = new GmailSmtpMailer('owner@gmail.com', 'unused', {
      sendMail,
    } as unknown as Transporter);

    await mailer.send(MESSAGE);

    expect(sendMail).toHaveBeenCalledWith({
      from: { name: 'Dukkan', address: 'owner@gmail.com' },
      ...MESSAGE,
    });
  });

  it('passes on a refusal from the mail server', async () => {
    const sendMail = jest.fn().mockRejectedValue(new Error('535 bad credentials'));
    const mailer = new GmailSmtpMailer('owner@gmail.com', 'unused', {
      sendMail,
    } as unknown as Transporter);

    await expect(mailer.send(MESSAGE)).rejects.toThrow('535');
  });

  it('talks to smtp.gmail.com on 465 over TLS', () => {
    expect(GMAIL_SMTP).toEqual({ host: 'smtp.gmail.com', port: 465, secure: true });
  });
});
