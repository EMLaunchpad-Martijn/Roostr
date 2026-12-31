// E-mail versturen via de HTTPS-API van een maildienst (Brevo of Resend) in plaats van via SMTP. Nodig waar uitgaande
// SMTP-poorten dicht zitten, zoals bij gratis diensten op Render (poorten 25, 465 en 587). Alleen het verzoek opbouwen
// staat hier, zodat het zonder netwerk te testen is; mail.ts verstuurt het.
import type { Mail } from "./mail-templates";

export type MailApi = "brevo" | "resend";

export const mailApiOf = (value: string | undefined): MailApi | null => (value === "brevo" || value === "resend" ? value : null);

/** "Roostr <noreply@school.be>" of "noreply@school.be" naar een naam en een adres. */
export function parseFrom(from: string): { name: string; email: string } {
  const match = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (match) return { name: match[1].trim() || "Roostr", email: match[2].trim() };
  return { name: "Roostr", email: from.trim() };
}

export function mailApiRequest(api: MailApi, key: string, from: string, to: string, mail: Mail): { url: string; init: RequestInit } {
  const headers = { "content-type": "application/json", accept: "application/json" };
  if (api === "brevo") {
    // Brevo vraagt één soort inhoud per bericht: de HTML-versie als die er is, anders de tekst.
    const body = { sender: parseFrom(from), to: [{ email: to }], subject: mail.subject, ...(mail.html ? { htmlContent: mail.html } : { textContent: mail.text }) };
    return { url: "https://api.brevo.com/v3/smtp/email", init: { method: "POST", headers: { ...headers, "api-key": key }, body: JSON.stringify(body) } };
  }
  const body = { from, to: [to], subject: mail.subject, text: mail.text, ...(mail.html ? { html: mail.html } : {}) };
  return { url: "https://api.resend.com/emails", init: { method: "POST", headers: { ...headers, authorization: `Bearer ${key}` }, body: JSON.stringify(body) } };
}
