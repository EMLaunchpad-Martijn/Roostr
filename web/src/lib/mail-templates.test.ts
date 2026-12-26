import assert from "node:assert/strict";
import { test } from "node:test";
import { absenceReportedMail, interimMail, invitationMail, substitutionCancelledMail, resetPasswordMail, substitutionMail, verificationMail, wishDecisionMail } from "./mail-templates";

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

test("leerkrachten horen wanneer ze wensen kunnen doorgeven, en krijgen een herinnering", async () => {
  const { wishPeriodMail } = await import("./mail-templates");
  const base = { name: "Katrien", schoolName: "Sint-Jozef", period: { from: "2027-05-03", until: "2027-05-14" }, url: "https://x.example/scholen/1" };
  const soon = wishPeriodMail({ ...base, today: "2027-04-28", reminder: false });
  assert.equal(soon.subject, "Geef je wensen door voor het rooster van Sint-Jozef");
  assert.match(soon.text, /Je kan van maandag 3 mei tot en met vrijdag 14 mei doorgeven wanneer je niet kan of liever geen les hebt/);
  const open = wishPeriodMail({ ...base, today: "2027-05-04", reminder: false });
  assert.match(open.text, /Je kan tot en met vrijdag 14 mei doorgeven/);
  const reminder = wishPeriodMail({ ...base, today: "2027-05-12", reminder: true });
  assert.equal(reminder.subject, "Herinnering: geef je wensen door voor het rooster van Sint-Jozef");
  assert.match(reminder.text, /Je gaf nog geen wensen door voor het rooster van Sint-Jozef\. Dat kan nog tot en met vrijdag 14 mei\./);
  assert.match(reminder.text, /Mijn wensen doorgeven: https:\/\/x\.example\/scholen\/1/);
});

test("mails rond goedkeuring en publiceren", async () => {
  const { approvalDecisionMail, approvalRequestMail, publishedMail } = await import("./mail-templates");
  const url = "https://roostr.example/scholen/abc";
  const asked = approvalRequestMail({ name: "Dirk", schoolName: "Sint-Jozef", requesterName: "Ria", versionName: "Versie 3", note: "Graag voor vrijdag <b>", url });
  assert.equal(asked.subject, "Rooster ter goedkeuring: Versie 3");
  assert.match(asked.text, /Ria vraagt je goedkeuring voor het rooster "Versie 3" van Sint-Jozef\./);
  assert.match(asked.text, /Bericht erbij: Graag voor vrijdag <b>/);
  assert.ok(!asked.html.includes("<b>"));
  assert.ok(!approvalRequestMail({ schoolName: "S", versionName: "V", note: "  ", url }).text.includes("Bericht erbij"));

  const yes = approvalDecisionMail({ name: "Ria", schoolName: "Sint-Jozef", approverName: "Dirk", versionName: "Versie 3", approved: true, url });
  assert.equal(yes.subject, "Goedgekeurd: Versie 3");
  assert.match(yes.text, /Je kan het nu publiceren\./);
  const no = approvalDecisionMail({ name: "Ria", schoolName: "Sint-Jozef", approverName: "Dirk", versionName: "Versie 3", approved: false, note: "LO niet op vrijdag", url });
  assert.equal(no.subject, "Afgekeurd: Versie 3");
  assert.match(no.text, /Opmerking: LO niet op vrijdag/);

  const published = publishedMail({ name: "Lien", schoolName: "Sint-Jozef", url });
  assert.equal(published.subject, "Het nieuwe rooster van Sint-Jozef staat klaar");
  assert.match(published.text, /^Dag Lien,/);
  assert.match(published.html, /href="https:\/\/roostr\.example\/scholen\/abc"/);
});

test("elke mail begint met het logo, opgehaald bij de site van de link", () => {
  const mail = verificationMail({ name: "Tom", url: "https://roostr.example/api/auth/verify?token=abc" });
  assert.match(mail.html, /<img src="https:\/\/roostr\.example\/roostr-logo\.png" width="134" height="100" alt="Roostr, powered by EM Launchpad"/);
  assert.ok(!mail.text.includes("roostr-logo"));
  const invite = invitationMail({ schoolName: "X", inviterName: "Y", roleLabel: "Directie", url: "http://localhost:3001/uitnodiging/1" });
  assert.match(invite.html, /src="http:\/\/localhost:3001\/roostr-logo\.png"/);
});

test("een vervanger leest wat, wanneer en waar", () => {
  const one = substitutionMail({ name: "Tom", schoolName: "BuSO", dateText: "vrijdag 18 december 2026", items: ["3de lesuur (10.20): Wiskunde 1A in A101"], url: "https://x.example/v" });
  assert.equal(one.subject, "Vervanging op vrijdag 18 december 2026");
  assert.match(one.text, /Op vrijdag 18 december 2026 neem je dit over in BuSO:\n- 3de lesuur \(10\.20\): Wiskunde 1A in A101/);
  const two = substitutionMail({ schoolName: "BuSO", dateText: "maandag", items: ["a", "<b>"], url: "https://x.example/v" });
  assert.match(two.text, /neem je deze 2 dingen over/);
  assert.ok(two.html.includes("- &lt;b&gt;"));
});

test("zelf afwezig gemeld: de roostermaker krijgt wie, wanneer en de opmerking", () => {
  const mail = absenceReportedMail({
    name: "Ria",
    teacherName: "Mevr. Peeters",
    schoolName: "BuSO",
    dateText: "maandag 1 maart 2027",
    partText: "voormiddag",
    note: "Taken in de <map>",
    url: "https://x.example/v",
  });
  assert.equal(mail.subject, "Mevr. Peeters is afwezig op maandag 1 maart 2027");
  assert.match(mail.text, /Mevr\. Peeters meldde zich afwezig op maandag 1 maart 2027 \(voormiddag\) in BuSO\./);
  assert.match(mail.text, /Opmerking: Taken in de <map>/);
  assert.ok(mail.html.includes("Taken in de &lt;map&gt;"));
  assert.ok(!absenceReportedMail({ teacherName: "X", schoolName: "S", dateText: "d", partText: "de hele dag", note: "", url: "https://x.example" }).text.includes("Opmerking"));
});

test("de interim hoort voor welke collega en tot wanneer", () => {
  const mail = interimMail({ name: "Ines", schoolName: "De Linde", teacherName: "Dhr. Peeters", fromText: "maandag 8 maart", untilText: "vrijdag 26 maart", url: "https://roostr.example/mijn-dag" });
  assert.equal(mail.subject, "Je neemt de lessen van Dhr. Peeters over");
  assert.match(mail.text, /interim voor Dhr\. Peeters in De Linde, van maandag 8 maart tot en met vrijdag 26 maart\./);
  const one = interimMail({ schoolName: "De Linde", teacherName: "X", fromText: "maandag 8 maart", untilText: "maandag 8 maart", url: "https://roostr.example" });
  assert.match(one.text, /op maandag 8 maart\./);
});

test("wie een vervanging verliest, hoort wat en wanneer", () => {
  const mail = substitutionCancelledMail({ name: "Tom", schoolName: "De Linde", whenText: "op maandag 8 maart", items: ["2de lesuur (9.15): Frans 1A in A101"], url: "https://roostr.example/mijn-dag" });
  assert.equal(mail.subject, "Vervanging valt weg op maandag 8 maart");
  assert.match(mail.text, /Dit neem je op maandag 8 maart niet meer over in De Linde:\r?\n- 2de lesuur \(9\.15\): Frans 1A in A101/);
  const two = substitutionCancelledMail({ schoolName: "De Linde", whenText: "van maandag 8 maart tot en met dinsdag 9 maart", items: ["a", "b"], url: "https://roostr.example" });
  assert.match(two.text, /Deze 2 dingen neem je van maandag 8 maart tot en met dinsdag 9 maart niet meer over/);
});
