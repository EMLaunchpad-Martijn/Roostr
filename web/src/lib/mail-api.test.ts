import assert from "node:assert/strict";
import { test } from "node:test";
import { mailApiOf, mailApiRequest, parseFrom } from "./mail-api";

const mail = { subject: "Je rooster", text: "Hallo", html: "<p>Hallo</p>" };

test("afzender lezen", () => {
  assert.deepEqual(parseFrom("Roostr <noreply@school.be>"), { name: "Roostr", email: "noreply@school.be" });
  assert.deepEqual(parseFrom('"BuSO De Linde" <rooster@delinde.be>'), { name: "BuSO De Linde", email: "rooster@delinde.be" });
  assert.deepEqual(parseFrom("rooster@delinde.be"), { name: "Roostr", email: "rooster@delinde.be" });
});

test("alleen Brevo en Resend", () => {
  assert.equal(mailApiOf("brevo"), "brevo");
  assert.equal(mailApiOf("resend"), "resend");
  assert.equal(mailApiOf("smtp"), null);
  assert.equal(mailApiOf(undefined), null);
});

test("een verzoek voor Brevo", () => {
  const { url, init } = mailApiRequest("brevo", "geheim", "Roostr <noreply@school.be>", "an@school.be", mail);
  assert.equal(url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(init.method, "POST");
  assert.equal((init.headers as Record<string, string>)["api-key"], "geheim");
  assert.deepEqual(JSON.parse(String(init.body)), {
    sender: { name: "Roostr", email: "noreply@school.be" },
    to: [{ email: "an@school.be" }],
    subject: "Je rooster",
    htmlContent: "<p>Hallo</p>",
  });
});

test("een verzoek voor Resend", () => {
  const { url, init } = mailApiRequest("resend", "re_geheim", "Roostr <noreply@school.be>", "an@school.be", mail);
  assert.equal(url, "https://api.resend.com/emails");
  assert.equal((init.headers as Record<string, string>).authorization, "Bearer re_geheim");
  assert.deepEqual(JSON.parse(String(init.body)), { from: "Roostr <noreply@school.be>", to: ["an@school.be"], subject: "Je rooster", text: "Hallo", html: "<p>Hallo</p>" });
});
