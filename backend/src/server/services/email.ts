import crypto from 'crypto';
import nodemailer from 'nodemailer';
import type { DevEmailMessage } from '../../../../shared/types.ts';

const devInbox: DevEmailMessage[] = [];
const MAX_DEV_EMAILS = 50;

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
}

export async function sendEmail(params: {
  to: string;
  subject: string;
  body: string;
  codeOrToken?: string;
}): Promise<{ deliveredVia: 'smtp' | 'dev_preview'; preview?: DevEmailMessage }> {
  if (isSmtpConfigured()) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT || 587) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || 'TenantOS <no-reply@tenantos.io>',
      to: params.to,
      subject: params.subject,
      text: params.body,
    });

    return { deliveredVia: 'smtp' };
  }

  const msg: DevEmailMessage = {
    id: crypto.randomBytes(6).toString('hex'),
    to: params.to.toLowerCase(),
    subject: params.subject,
    body: params.body,
    codeOrToken: params.codeOrToken,
    createdAt: new Date().toISOString(),
  };

  devInbox.unshift(msg);
  if (devInbox.length > MAX_DEV_EMAILS) {
    devInbox.pop();
  }

  return { deliveredVia: 'dev_preview', preview: msg };
}

export function getRecentDevEmailFor(email: string): DevEmailMessage | null {
  if (isSmtpConfigured()) return null;
  const target = email.toLowerCase();
  return devInbox.find((m) => m.to === target) || null;
}
