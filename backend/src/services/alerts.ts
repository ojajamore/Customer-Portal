import nodemailer from 'nodemailer';

type AlertPayload = {
  reference: string;
  type: string;
  priority: string;
};

export type AlertMail = {
  from: string;
  to: string;
  subject: string;
  text: string;
};

export type MailSender = (mail: AlertMail) => Promise<unknown>;

export const urgentAlertMail = (
  payload: AlertPayload,
  from: string,
  to: string,
): AlertMail => ({
  from,
  to,
  subject: `Urgent submission ${payload.reference}`,
  text: `Reference: ${payload.reference}\nType: ${payload.type}\nPriority: ${payload.priority}\n`,
});

export const sendAlertMail: MailSender = async (mail) => {
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: user ? { user, pass: process.env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
  });

  try {
    await transport.sendMail(mail);
  } finally {
    transport.close();
  }
};

export const enqueueAlert = async (
  payload: AlertPayload,
  sendMail: MailSender = sendAlertMail,
): Promise<void> => {
  const host = process.env.SMTP_HOST;
  const to = process.env.ALERT_EMAIL_TO;
  const from = process.env.ALERT_EMAIL_FROM || process.env.SMTP_USER;

  if (!host || !to || !from) {
    strapi.log.warn('urgent-alert skipped: SMTP destination not configured');
    return;
  }

  try {
    await sendMail(urgentAlertMail(payload, from, to));
    strapi.log.info(`urgent-alert sent ${payload.reference} ${payload.type} ${payload.priority}`);
  } catch (error) {
    strapi.log.error(`urgent-alert failed ${payload.reference}: ${String(error)}`);
  }
};

type UploadQuotaAlertPayload = {
  totalBytes: number;
  thresholdBytes: number;
  capBytes: number;
};

export const enqueueUploadQuotaAlert = async (payload: UploadQuotaAlertPayload): Promise<void> => {
  strapi.log.info(
    `upload-quota-alert ${payload.totalBytes} ${payload.thresholdBytes} ${payload.capBytes}`,
  );
};

export default { enqueueAlert, enqueueUploadQuotaAlert, urgentAlertMail };
