import "server-only";
import nodemailer from "nodemailer";

export const smtpReady = () => Boolean(process.env.SMTP_URL && process.env.SMTP_FROM);

export async function sendMail(to: string, subject: string, text: string) {
  if (!smtpReady()) return false;
  await nodemailer.createTransport(process.env.SMTP_URL!).sendMail({ from: process.env.SMTP_FROM, to, subject, text });
  return true;
}
