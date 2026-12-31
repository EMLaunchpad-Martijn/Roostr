import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { mailApiOf, mailApiRequest } from "@/lib/mail-api";
import type { Mail } from "@/lib/mail-templates";

// Roostr verstuurt e-mail via een gewone mailserver (SMTP_HOST) of via de HTTPS-API van een maildienst
// (MAIL_PROVIDER=brevo of resend met MAIL_API_KEY), voor waar SMTP-poorten dicht zitten. Zonder een van beide
// verstuurt het niets: uitnodigingen deel je dan met een link, en accounts werken zonder bevestiging van het e-mailadres.
const api = () => (process.env.MAIL_API_KEY ? mailApiOf(process.env.MAIL_PROVIDER) : null);
export const mailEnabled = () => Boolean(api() || process.env.SMTP_HOST);
const sender = () => process.env.MAIL_FROM ?? process.env.SMTP_FROM ?? "Roostr <noreply@localhost>";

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
  const via = api();
  if (via) {
    const { url, init } = mailApiRequest(via, process.env.MAIL_API_KEY!, sender(), to, mail);
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    // Geen adres of inhoud in de fout: die komt in de logboeken terecht.
    if (!response.ok) throw new Error(`De maildienst (${via}) weigerde het bericht: status ${response.status}.`);
    return;
  }
  await transport().sendMail({
    from: sender(),
    to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
}
