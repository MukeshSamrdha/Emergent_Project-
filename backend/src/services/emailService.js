import nodemailer from 'nodemailer';
import { logger } from '../config/logger.js';

const capturedOutbox = [];

function createTransport() {
  if (process.env.SMTP_HOST) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }
  return nodemailer.createTransport({ jsonTransport: true });
}

export async function sendEmail({ to, subject, text, html }) {
  const from = process.env.EMAIL_FROM || 'no-reply@stockpilot.local';
  const transport = createTransport();
  const info = await transport.sendMail({ from, to, subject, text, html });

  if (!process.env.SMTP_HOST) {
    capturedOutbox.push({ to, subject, text, html, sentAt: new Date().toISOString() });
    if (capturedOutbox.length > 100) capturedOutbox.shift();
    logger.debug({ to, subject }, 'Email captured in local JSON transport');
  }

  return info;
}

export function getCapturedEmails() {
  return [...capturedOutbox];
}

export function clearCapturedEmails() {
  capturedOutbox.length = 0;
}
