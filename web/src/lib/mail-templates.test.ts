import assert from "node:assert/strict";
import { test } from "node:test";
import { invitationMail, resetPasswordMail, verificationMail, wishDecisionMail } from "./mail-templates";

test("uitnodiging noemt de school, de collega en de rol", () => {
  const mail = invitationMail({ schoolName: "Sint-Jozefscollege", inviterName: "Ria Roostermaker", roleLabel: "Leerkracht", url: "https://roostr.example/uitnodiging/abc" });
  assert.equal(mail.subject, "Werk mee aan het rooster van Sint-Jozefscollege");
  assert.match(mail.text, /Ria Roostermaker nodigt je uit .* Sint-Jozefscollege, als leerkracht\./);
  assert.match(mail.text, /https:\/\/roostr\.example\/uitnodiging\/abc/);
  assert.match(mail.html, /href="https:\/\/roostr\.example\/uitnodiging\/abc"/);
});

test("namen kunnen de opmaak van de mail niet breken", () => {
  const mail = invitationMail({ schoolName: `<script>alert("x")</script>`, inviterName: "A & B", roleLabel: "Directie", url: "https://x.example/?a=1&b=2" });
  assert.ok(!mail.html.includes("<script>"));
  assert.match(mail.html, /&lt;script&gt;/);
  assert.match(mail.html, /A &amp; B/);
  assert.match(mail.html, /href="https:\/\/x\.example\/\?a=1&amp;b=2"/);
  // In de gewone tekst blijft alles letterlijk staan.
  assert.match(mail.text, /https:\/\/x\.example\/\?a=1&b=2/);
});

test("bevestigen en nieuw wachtwoord spreken de gebruiker aan", () => {
  assert.match(verificationMail({ name: "Tom", url: "https://x.example/v" }).text, /^Dag Tom,/);
  assert.match(verificationMail({ name: "", url: "https://x.example/v" }).text, /^Dag,/);
  const reset = resetPasswordMail({ name: "Tom", url: "https://x.example/r" });
  assert.equal(reset.subject, "Kies een nieuw wachtwoord voor Roostr");
  assert.match(reset.text, /je wachtwoord blijft hetzelfde/);
});

test("de leerkracht hoort wat er met de wensen gebeurd is", () => {
  const yes = wishDecisionMail({ name: "Katrien", schoolName: "Sint-Jozefscollege", accepted: true, url: "https://x.example/scholen/1" });
  assert.equal(yes.subject, "Je wensen voor het rooster zijn overgenomen");
  assert.match(yes.text, /tellen mee bij de volgende berekening/);
  const no = wishDecisionMail({ name: "Katrien", schoolName: "Sint-Jozefscollege", accepted: false, url: "https://x.example/scholen/1" });
  assert.equal(no.subject, "Je wensen voor het rooster zijn niet overgenomen");
  assert.match(no.text, /niet overgenomen/);
});
