import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import type { Mail } from "@/lib/mail-templates";

// Roostr verstuurt e-mail via een gewone mailserver (SMTP). Zonder SMTP_HOST
// verstuurt het niets: uitnodigingen deel je dan met een link, en accounts werken
// zonder bevestiging van het e-mailadres.
export const mailEnabled = () => Boolean(process.env.SMTP_HOST);

let transporter: Transporter | null = null;

function transport(): Transporter {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT ?? 587);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      // Poort 465 versleutelt meteen; andere poorten schakelen over met STARTTLS als de server dat aanbiedt.
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? "" } : undefined,
    });
  }
  return transporter;
}

export async function sendMail(to: string, mail: Mail): Promise<void> {
  if (!mailEnabled()) return;
  await transport().sendMail({
    from: process.env.SMTP_FROM ?? "Roostr <noreply@localhost>",
    to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
}
