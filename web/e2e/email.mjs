// End-to-end controle van e-mail: e-mailadres bevestigen, uitnodiging per mail,
// berichten over wensen, publiceren en goedkeuring, en een nieuw wachtwoord kiezen. De mails komen aan bij een nagebootste
// mailserver (e2e/smtp-stub.mjs) die dit script zelf start.
//
// Vereist een webapp die met die mailserver praat, op een eigen poort:
//   SMTP_HOST=127.0.0.1 SMTP_PORT=2525 SMTP_FROM="Roostr <roostr@example.com>" \
//   BETTER_AUTH_URL=http://localhost:3001 npx next start -p 3001
//   BASE_URL=http://localhost:3001 node e2e/email.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startPushStub } from "./push-stub.mjs";
import { startSmtpStub } from "./smtp-stub.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3001";
const shots = process.argv[2];
const stamp = Date.now();
const ria = { name: "Ria Roostermaker", email: `ria-mail-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const tom = { name: "Tom Leerkracht", email: `tom-mail-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

const mailbox = await startSmtpStub(2525);
const pushes = await startPushStub(2626);
const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
const newPage = async () => (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();

async function register(page, person, next) {
  await page.goto(`${base}/login?mode=registreren${next ? `&next=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel("Naam").fill(person.name);
  await page.getByLabel("E-mailadres").fill(person.email);
  await page.getByLabel("Wachtwoord").fill(person.password);
  await page.getByRole("button", { name: "Account maken" }).click();
  await page.locator("[data-verify-email]").waitFor();
}

// 1. Registreren: eerst het e-mailadres bevestigen, pas dan kom je binnen.
const page = await newPage();
await register(page, ria);
await page.getByText(ria.email).waitFor();
await shot(page, "1-bevestig-je-adres");
const verify = await mailbox.waitFor(ria.email);
assert.equal(verify.subject, "Bevestig je e-mailadres voor Roostr");
assert.match(verify.text, /Dag Ria Roostermaker,/);

// Elke mail begint met het logo, en dat adres geeft ook echt de afbeelding.
const logoUrl = /<img src="([^"]+)"/.exec(verify.text)?.[1];
assert.equal(logoUrl, `${base}/roostr-logo.png`);
const logoResponse = await fetch(logoUrl);
assert.equal(logoResponse.status, 200);
assert.equal(logoResponse.headers.get("content-type"), "image/png");
if (shots) {
  // De mail zoals een mailprogramma ze toont.
  const mailPage = await newPage();
  await mailPage.setContent(verify.text.slice(verify.text.indexOf("<!doctype html>"), verify.text.indexOf("</html>") + 7));
  await mailPage.locator("img").evaluate((img) => img.decode());
  await mailPage.screenshot({ path: `${shots}/mail-met-logo.png` });
  await mailPage.close();
}

// Zonder bevestiging kom je er niet in; aanmelden stuurt wel een nieuwe mail.
await page.goto(`${base}/scholen`);
await page.waitForURL(/\/login/);
await page.getByLabel("E-mailadres").fill(ria.email);
await page.getByLabel("Wachtwoord").fill(ria.password);
await page.getByRole("button", { name: "Aanmelden" }).click();
await page.locator("[data-verify-email]").waitFor();
const again = await mailbox.waitFor(ria.email);
assert.equal(again.subject, "Bevestig je e-mailadres voor Roostr");

// De link uit de mail bevestigt het adres en meldt meteen aan.
await page.goto(mailbox.linkIn(again, `${base}/api/auth/verify-email`));
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await page.getByLabel(/Begin met de gegevens van de demoschool/).check();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = page.url();

// Op deze webapp staat de assistent uit: de knop en het paneel zeggen dat hij binnenkort komt, met een abonnement.
await page.getByRole("button", { name: "Vraag het de assistent" }).click();
const soon = page.locator("[data-assistant] [data-assistant-off]");
await soon.getByText("De AI-assistent komt eraan").waitFor();
await soon.getByText(/deel van een betaald abonnement/).waitFor();
assert.equal(await page.locator("[data-assistant]").getByLabel("Je vraag aan de assistent").count(), 0, "geen vraagveld zolang hij er niet is");
await page.locator("[data-assistant-soon]").waitFor();
await page.locator("[data-assistant]").getByRole("button", { name: "Sluiten" }).click();

// 2. Een collega uitnodigen: de uitnodiging komt per e-mail.
await page.goto(`${schoolUrl}/team`);
await page.getByLabel("E-mailadres").fill(tom.email);
await page.getByRole("button", { name: "Uitnodiging maken" }).click();
await page.getByText("Je collega kreeg een e-mail met deze link.").waitFor();
const invitation = await mailbox.waitFor(tom.email);
assert.equal(invitation.subject, "Werk mee aan het rooster van Sint-Jozefscollege");
assert.match(invitation.text, /Ria Roostermaker nodigt je uit/);
const inviteLink = mailbox.linkIn(invitation, `${base}/uitnodiging/`);
await shot(page, "2-uitnodiging-verstuurd");

// Tom volgt de link, maakt een account, bevestigt zijn adres en komt terug bij de uitnodiging.
const tp = await newPage();
await tp.goto(inviteLink);
await tp.waitForURL(/\/login\?next=/);
await register(tp, tom, new URL(inviteLink).pathname);
const verifyTom = await mailbox.waitFor(tom.email);
await tp.goto(mailbox.linkIn(verifyTom, `${base}/api/auth/verify-email`));
await tp.waitForURL(/\/uitnodiging\//);
await tp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await tp.waitForURL(/\/scholen\/[^/]+$/);
assert.equal(tp.url(), schoolUrl);

// Tom geeft wensen door; Ria neemt ze over en Tom krijgt daar een mail over.
await page.reload();
const linkSelect = page.getByLabel(`Leerkracht in het rooster voor ${tom.name}`);
await linkSelect.selectOption({ label: "Dhr. Janssens" });
await linkSelect.and(page.locator(":not([disabled])")).waitFor();

// Ria kiest een periode om wensen door te geven en verwittigt de leerkrachten: Tom krijgt een mail,
// en omdat hij nog niets doorgaf daarna ook een herinnering.
const dayFromNow = (days) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
const setting = page.locator("[data-wish-period-setting]");
await page.getByLabel("Eerste dag").fill(dayFromNow(-1));
await page.getByLabel("Laatste dag").fill(dayFromNow(3));
await setting.getByLabel("Verwittig de leerkrachten met een account per e-mail").check();
await page.getByRole("button", { name: "Periode bewaren" }).click();
await setting.getByRole("status").getByText("De periode is bewaard. 1 leerkracht krijgt een mail.").waitFor();
const call = await mailbox.waitFor(tom.email);
assert.equal(call.subject, "Geef je wensen door voor het rooster van Sint-Jozefscollege");
assert.match(call.text, /Dag Tom Leerkracht,/);
assert.match(call.text, /Je kan tot en met \S+ \d+ \S+( \d{4})? doorgeven wanneer je niet kan of liever geen les hebt/);
assert.equal(mailbox.linkIn(call, `${base}/scholen/`), schoolUrl);
await setting.getByRole("button", { name: "Herinnering sturen" }).click();
await setting.getByRole("status").getByText("1 leerkracht krijgt een herinnering.").waitFor();
const reminder = await mailbox.waitFor(tom.email);
assert.equal(reminder.subject, "Herinnering: geef je wensen door voor het rooster van Sint-Jozefscollege");
assert.match(reminder.text, /Je gaf nog geen wensen door/);
await shot(page, "2a-wensperiode");

await tp.reload();
await tp.getByRole("button", { name: "Mijn wensen doorgeven" }).first().click();
await tp.getByRole("button", { name: "Donderdag, lesuur 8: vrij" }).click();
await tp.getByRole("button", { name: "Doorgeven aan de roostermaker" }).click();
await tp.getByRole("dialog").waitFor({ state: "detached" });
// Wie al iets doorgaf, krijgt geen herinnering meer.
await page.reload();
await setting.locator('[data-wish-progress="1/1"]').waitFor();
assert.equal(await setting.getByRole("button", { name: "Herinnering sturen" }).count(), 0);
await page.goto(schoolUrl);
await page.locator("[data-wish-requests]").getByRole("button", { name: "Bekijken" }).click();
await page.getByRole("dialog").getByRole("button", { name: "Overnemen", exact: true }).click();
const decision = await mailbox.waitFor(tom.email);
assert.equal(decision.subject, "Je wensen voor het rooster zijn overgenomen");
assert.match(decision.text, /Dag Tom Leerkracht,/);

// Ria publiceert een rooster: Tom krijgt een mail dat het klaarstaat, Ria zelf niet.
await page.getByRole("dialog").getByText("Alle wensen zijn behandeld.").waitFor();
await page.getByRole("dialog").getByRole("button", { name: "Sluiten" }).last().click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await page.getByRole("button", { name: "Bewaren" }).click();
await page.getByRole("button", { name: "Publiceren" }).click();
const published = await mailbox.waitFor(tom.email);
assert.equal(published.subject, "Het nieuwe rooster van Sint-Jozefscollege staat klaar");
assert.equal(mailbox.linkIn(published, `${base}/scholen/`), schoolUrl);
assert.ok(!mailbox.mails.some((m) => m.to.includes(ria.email) && m.subject === published.subject), "wie publiceert krijgt zelf geen mail");
assert.ok(!published.text.includes("verandert er"), "bij het eerste rooster is er niets te vergelijken");

// Een tweede rooster publiceren: Tom (Dhr. Janssens) leest in de mail wat er voor hem verandert, en ziet dat ook in Roostr.
// Eerst geeft Tom een lesuur waarop hij nu lesgeeft door als niet beschikbaar, zodat er zeker iets verschuift.
await page.getByText("Gepubliceerd", { exact: true }).waitFor();
await tp.goto(schoolUrl);
const busySlot = await tp.locator("[data-slot]").evaluateAll((cells) => cells.find((c) => c.textContent.trim() !== "")?.getAttribute("data-slot"));
assert.ok(busySlot, "Tom heeft lessen in het gepubliceerde rooster");
const [busyDay, busyPeriod] = busySlot.split("-").map(Number);
const dayNames = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"];
await tp.getByRole("button", { name: "Mijn wensen doorgeven" }).first().click();
await tp.getByRole("button", { name: `${dayNames[busyDay]}, lesuur ${busyPeriod + 1}: vrij` }).click();
await tp.getByRole("button", { name: "Doorgeven aan de roostermaker" }).click();
await tp.getByRole("dialog").waitFor({ state: "detached" });
await page.reload();
await page.locator("[data-wish-requests]").getByRole("button", { name: "Bekijken" }).click();
await page.getByRole("dialog").getByRole("button", { name: "Overnemen", exact: true }).click();
await mailbox.waitFor(tom.email);
await page.getByRole("dialog").getByText("Alle wensen zijn behandeld.").waitFor();
await page.getByRole("dialog").getByRole("button", { name: "Sluiten" }).last().click();
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await page.getByRole("button", { name: "Bewaren" }).click();
await page.getByRole("button", { name: "Publiceren" }).click();
const republished = await mailbox.waitFor(tom.email);
assert.equal(republished.subject, published.subject);
const changeCount = Number(/Dit verandert er voor jou \((\d+) wijzigingen\)/.exec(republished.text)?.[1] ?? (/Dit verandert er voor jou:/.test(republished.text) ? 1 : 0));
assert.ok(changeCount > 0, `het lesuur dat Tom niet meer kan, verschuift: ${republished.text.slice(0, 800)}`);
assert.match(republished.text, new RegExp(`niet meer ${dayNames[busyDay].toLowerCase()} het ${busyPeriod + 1}(ste|de) uur`));
await tp.goto(schoolUrl);
await tp.locator(`[data-my-changes="${changeCount}"]`).waitFor();
await shot(tp, "2b-wat-verandert");
await tp.locator("[data-my-changes]").getByRole("button", { name: "Gezien" }).click();
await tp.reload();
await tp.getByRole("button", { name: "Mijn rooster" }).waitFor();
assert.equal(await tp.locator("[data-my-changes]").count(), 0, "na Gezien blijft het weg");
console.log(`Tweede rooster: ${changeCount} wijzigingen voor Dhr. Janssens.`);

// Een roosterwissel: Ria plant een nieuwe versie vanaf over twee weken. Tom krijgt nu al een mail, ziet de versie
// met "Vanaf …" in de lijst, en daarna zet Ria de planning weer stop.
const future = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await page.getByRole("button", { name: "Bewaren" }).click();
await page.locator("[data-plan-later] summary").click();
await page.getByLabel("Geldt vanaf").fill(future);
await page.getByRole("button", { name: "Publiceren vanaf deze datum" }).click();
await page.locator(`[data-planned="${future}"]`).waitFor();
const plannedMail = await mailbox.waitFor(tom.email);
assert.match(plannedMail.subject, /^Vanaf \S+ \d+ \S+ \d{4} geldt een nieuw rooster in Sint-Jozefscollege$/);
assert.match(plannedMail.text, /Tot dan blijft het huidige rooster gelden\./);
assert.match(plannedMail.text, /Dit verandert er voor jou|Voor jou verandert er niets/);
await shot(page, "2c-gepland");
await tp.goto(schoolUrl);
await tp.locator('[data-status="gepland"]', { hasText: /^Vanaf / }).waitFor();
assert.equal(await tp.locator('[data-status="gepubliceerd"]').count(), 1, "het huidige rooster blijft gepubliceerd");
await page.getByRole("button", { name: "Planning stopzetten" }).click();
await page.locator('[data-status="gepland"]').waitFor({ state: "detached" });

// Ria regelt een vervanging en kiest Tom (Dhr. Janssens) als vervanger: hij krijgt een mail met wat, wanneer en waar.
await page.goto(`${schoolUrl}/vervangingen`);
const planner = page.locator("[data-substitutions]");
let chosen = false;
for (let i = 0; i < 6 && !chosen; i++) {
  const date = await planner.getAttribute("data-date");
  await page.getByLabel("Afwezige leerkracht toevoegen").selectOption({ label: "Mevr. Peeters" });
  await page.locator('[data-absent="Mevr. Peeters"]').waitFor();
  const rows = page.locator("[data-affected]");
  for (let r = 0; r < (await rows.count()) && !chosen; r++) {
    await rows.nth(r).getByLabel(/^Wat gebeurt er met /).selectOption("vervanger");
    const option = rows.nth(r).locator("[data-substitute] option", { hasText: /^Dhr\. Janssens/ });
    if ((await option.count()) > 0) {
      await rows.nth(r).locator("[data-substitute]").selectOption(await option.getAttribute("value"));
      chosen = true;
    } else await rows.nth(r).getByLabel(/^Wat gebeurt er met /).selectOption("");
  }
  if (chosen) break;
  await page.getByRole("button", { name: "Mevr. Peeters is toch aanwezig" }).click();
  await page.getByRole("link", { name: "Volgende lesdag" }).click();
  await page.locator(`[data-substitutions]:not([data-date="${date}"])`).waitFor();
}
assert.ok(chosen, "Dhr. Janssens kan een les van Mevr. Peeters overnemen");
assert.ok(await page.getByLabel("Vervangers met een account een mail sturen").isChecked());
await page.getByRole("button", { name: "Vervangingen bewaren" }).click();
await page.getByRole("status").getByText("De vervangingen zijn bewaard. 1 vervanger krijgt een mail.").waitFor();
const substitution = await mailbox.waitFor(tom.email);
assert.match(substitution.subject, /^Vervanging op \S+ \d+ \S+ \d{4}$/);
assert.match(substitution.text, /Dag Tom Leerkracht,/);
assert.match(substitution.text, /neem je dit over in Sint-Jozefscollege:\r?\n- \d+(ste|de) lesuur \([\d.]+\): .+ in \S+/);
assert.equal(mailbox.linkIn(substitution, `${base}/scholen/`).split("?")[0], `${schoolUrl}/vervangingen`);
await shot(page, "2c-vervanging");

// Tom zet pushberichten aan op zijn toestel (de pushdienst is nagebootst; de browser zelf kan in de test
// geen echte pushdienst bereiken). Een andere site kan dat niet in zijn plaats.
await tp.goto(`${schoolUrl}/meldingen`);
// Headless Chromium weigert meldingen altijd (ook met toestemming): dan zegt Roostr hoe je ze toelaat.
await tp.locator("[data-push='geblokkeerd']").getByText("Je browser blokkeert meldingen van Roostr.").waitFor();
const subscribed = await tp.evaluate(async (sub) => (await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub) })).status, pushes.subscription("tom"));
assert.equal(subscribed, 200);
const foreign = await tp.evaluate(async (sub) => (await fetch("/api/push", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(sub) })).status, pushes.subscription("aanval"));
assert.equal(foreign, 403, "zonder JSON geen abonnement");
const elsewhere = await tp.evaluate(async (sub) => (await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub) })).status, { ...pushes.subscription("x"), endpoint: "https://evil.example/push" });
assert.equal(elsewhere, 400, "alleen de pushdiensten van de browsers");
// Een testbericht komt alleen op de eigen toestellen, en niet twee keer kort na elkaar.
const testStatus = (school) => tp.evaluate(async (s) => (await fetch("/api/push/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ school: s }) })).status, school);
assert.equal(await testStatus(schoolUrl.split("/").pop()), 200);
const test = await pushes.waitFor((m) => m.path === "/push/tom" && m.payload?.body === "Pushberichten werken op dit toestel.");
assert.match(test.payload.url, /\/meldingen$/);
assert.equal(await testStatus(schoolUrl.split("/").pop()), 429);
assert.equal(await testStatus("een-andere-school"), 404);

// Ria laat die les toch wegvallen: Tom hoort dat hij niet meer moet komen.
const tomRow = page.locator("[data-affected]", { has: page.locator("[data-substitute] option:checked", { hasText: /^Dhr\. Janssens/ }) });
await tomRow.getByLabel(/^Wat gebeurt er met /).selectOption("vervalt");
await page.getByRole("button", { name: "Vervangingen bewaren" }).click();
await page.getByRole("status").getByText("De vervangingen zijn bewaard.", { exact: false }).waitFor();
const cancelled = await mailbox.waitFor(tom.email);
assert.match(cancelled.subject, /^Vervanging valt weg op \S+ \d+ \S+ \d{4}$/);
assert.match(cancelled.text, /Dit neem je op .+ niet meer over in Sint-Jozefscollege:\r?\n- \d+(ste|de) lesuur \([\d.]+\): .+/);
// Dezelfde melding komt als pushbericht op het toestel van Tom: versleuteld, met de school en de link.
const push = await pushes.waitFor((m) => m.path === "/push/tom" && /valt weg/.test(m.payload?.body ?? ""));
assert.equal(push.payload.title, "Roostr · Sint-Jozefscollege");
assert.match(push.payload.body, /^Je vervanging op .+ valt weg: \d+(ste|de) lesuur/);
assert.match(push.payload.url, /^\/scholen\/[^/]+\/mijn-dag\?datum=\d{4}-\d{2}-\d{2}$/);
assert.match(push.headers.authorization, /^vapid t=.+, k=.+/);
assert.equal(push.headers["content-encoding"], "aes128gcm");
assert.equal(pushes.received.filter((m) => m.path === "/push/aanval").length, 0);

// Tom wil geen pushbericht als een rooster op zijn goedkeuring wacht: de melding zelf blijft wel komen.
await tp.goto(`${schoolUrl}/meldingen`);
const approvalKind = tp.locator("[data-push-kinds]").getByRole("checkbox", { name: /^Goedkeuring/ });
assert.ok(await approvalKind.isChecked(), "standaard staat elke soort aan");
await approvalKind.uncheck();
await tp.locator("[data-push-kinds]").getByRole("status").getByText("Bewaard.").waitFor();
await tp.reload();
assert.equal(await tp.locator("[data-push-kinds]").getByRole("checkbox", { name: /^Goedkeuring/ }).isChecked(), false, "de keuze blijft bewaard");
assert.ok(await tp.locator("[data-push-kinds]").getByRole("checkbox", { name: /^Vervanging/ }).isChecked());

// Tom meldt zich zelf afwezig op "Mijn dag": Ria (roostermaker) krijgt een mail met wie, wanneer en de opmerking.
await tp.goto(`${schoolUrl}/mijn-dag`);
const ownDate = await tp.locator("[data-my-day]").getAttribute("data-date");
await tp.getByRole("button", { name: "Afwezig melden" }).click();
await tp.getByLabel("Wanneer afwezig").selectOption("namiddag");
await tp.getByLabel("Opmerking voor de vervanger").fill("Toets ligt klaar");
await tp.getByRole("button", { name: "Afwezigheid melden" }).click();
await tp.getByRole("status").getByText("Je afwezigheid is gemeld. De roostermaker kreeg een mail.").waitFor();
const reported = await mailbox.waitFor(ria.email);
assert.match(reported.subject, /^Dhr\. Janssens is afwezig op \S+ \d+ \S+ \d{4}$/);
assert.match(reported.text, /meldde zich afwezig op .+ \(namiddag\) in Sint-Jozefscollege\./);
assert.match(reported.text, /Opmerking: Toets ligt klaar/);
assert.equal(mailbox.linkIn(reported, `${base}/scholen/`), `${schoolUrl}/vervangingen?datum=${ownDate}`);
assert.ok(!mailbox.mails.some((m) => m.to.includes(tom.email) && m.subject === reported.subject), "wie zich meldt, krijgt zelf geen mail");
await tp.getByRole("button", { name: "Afwezigheid intrekken" }).click();
await tp.getByRole("status").getByText("Je afwezigheid is ingetrokken.").waitFor();

// Tom wordt directie. Ria vraagt goedkeuring voor een nieuwe versie: Tom krijgt de vraag per mail,
// keurt af met een reden, en Ria krijgt het antwoord.
await page.goto(`${schoolUrl}/team`);
await page.getByLabel(`Rol van ${tom.name}`).selectOption("directie");
await page.getByLabel(`Rol van ${tom.name}`).and(page.locator(":not([disabled])")).waitFor();
await page.goto(schoolUrl);
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await page.getByRole("button", { name: "Bewaren" }).click();
await page.getByRole("button", { name: /^Versie 4/ }).waitFor();
await page.getByLabel("Opmerking").fill("Graag nakijken voor vrijdag.");
await page.getByRole("button", { name: "Goedkeuring vragen" }).click();
const asked = await mailbox.waitFor(tom.email);
assert.equal(asked.subject, "Rooster ter goedkeuring: Versie 4");
assert.match(asked.text, /Ria Roostermaker vraagt je goedkeuring/);
assert.match(asked.text, /Bericht erbij: Graag nakijken voor vrijdag\./);
// Geen pushbericht voor de goedkeuring: Tom zette die soort uit.
await new Promise((r) => setTimeout(r, 1500));
assert.equal(pushes.received.filter((m) => m.path === "/push/tom" && /goedkeuring/.test(m.payload?.body ?? "")).length, 0, "goedkeuring staat uit voor pushberichten");
await tp.goto(mailbox.linkIn(asked, `${base}/scholen/`));
await tp.locator("[data-approval-requests]").waitFor();
await tp.getByRole("button", { name: /^Versie 4/ }).click();
await tp.getByLabel("Opmerking").fill("LO liever niet op vrijdagnamiddag.");
await tp.getByRole("button", { name: "Afkeuren" }).click();
const refused = await mailbox.waitFor(ria.email);
assert.equal(refused.subject, "Afgekeurd: Versie 4");
assert.match(refused.text, /Tom Leerkracht heeft het rooster "Versie 4" van Sint-Jozefscollege afgekeurd\./);
assert.match(refused.text, /Opmerking: LO liever niet op vrijdagnamiddag\./);
await shot(tp, "2b-afgekeurd");

// Dezelfde berichten staan ook bij Meldingen in Roostr zelf (voor scholen zonder mailserver), zonder de opmerking
// bij een afwezigheid. Na het openen staan ze op gelezen.
const notificationsOf = async (p) => {
  await p.goto(schoolUrl);
  await p.waitForFunction(() => Number(document.querySelector("[data-notifications]")?.getAttribute("data-notifications")) > 0);
  await p.locator("[data-notifications]").click();
  await p.waitForURL(/\/meldingen$/);
  await p.locator("[data-notification-list]").waitFor();
  return p.locator("[data-notification]").evaluateAll((items) => items.map((i) => `${i.getAttribute("data-notification")}: ${i.textContent}`));
};
const tomSees = await notificationsOf(tp);
for (const kind of ["vervanging", "rooster", "wensen", "goedkeuring"]) assert.ok(tomSees.some((t) => t.startsWith(`${kind}:`)), `Tom: ${kind} in ${tomSees.join(" | ")}`);
assert.ok(tomSees.some((t) => /Je vervangt op .+: \d+(ste|de) lesuur/.test(t)), "de vervanging met wat en wanneer");
assert.ok(tomSees.some((t) => /Je vervanging op .+ valt weg: \d+(ste|de) lesuur/.test(t)), "en dat ze wegviel");
// Het belletje gaat na het openen meteen naar nul.
await tp.waitForFunction(() => document.querySelector("[data-notifications]")?.getAttribute("data-notifications") === "0");
await shot(tp, "2d-meldingen");
const riaSees = await notificationsOf(page);
const absent = riaSees.find((t) => t.startsWith("afwezig:"));
assert.match(absent, /Dhr\. Janssens meldt zich afwezig op .+ \(namiddag\)\./);
assert.doesNotMatch(absent, /Toets ligt klaar/, "geen opmerking in de melding");
assert.ok(riaSees.some((t) => /^wensen:.+ gaf wensen door voor het rooster\. Bekijk ze bij Wensen van leerkrachten\./.test(t)), `Ria: nieuwe wensen in ${riaSees.join(" | ")}`);
assert.ok(riaSees.some((t) => /goedkeuring:.*Tom Leerkracht heeft "Versie 4" afgekeurd\./.test(t)));
await page.reload();
await page.locator("[data-notification-list]").waitFor();
await page.waitForFunction(() => document.querySelector("[data-notifications]")?.getAttribute("data-notifications") === "0");
assert.equal(await page.locator("[data-unread]").count(), 0, "alles gelezen");

// 3. Wachtwoord vergeten: een link per mail, een nieuw wachtwoord, en het oude werkt niet meer.
const fp = await newPage();
await fp.goto(`${base}/login`);
await fp.getByRole("link", { name: "Wachtwoord vergeten?" }).click();
await fp.waitForURL(/\/wachtwoord-vergeten$/);
// Next houdt de vorige pagina verborgen in de DOM: kies telkens het zichtbare veld.
const shown = (locator) => locator.locator("visible=true");
await shown(fp.getByLabel("E-mailadres")).fill(tom.email);
await fp.getByRole("button", { name: "Stuur me een link" }).click();
await fp.locator("[data-reset-sent]").waitFor();
await shot(fp, "3-bekijk-je-mailbox");
const reset = await mailbox.waitFor(tom.email);
assert.equal(reset.subject, "Kies een nieuw wachtwoord voor Roostr");
await fp.goto(mailbox.linkIn(reset, `${base}/api/auth/reset-password/`));
await fp.waitForURL(/\/wachtwoord-herstellen\?token=/);
const resetUrl = fp.url();
await fp.getByLabel("Nieuw wachtwoord").fill("een-heel-nieuw-wachtwoord");
await fp.getByLabel("Nog een keer").fill("iets-anders-getypt");
await fp.getByRole("button", { name: "Wachtwoord bewaren" }).click();
await fp.getByText("De twee wachtwoorden zijn niet hetzelfde.").waitFor();
await fp.getByLabel("Nog een keer").fill("een-heel-nieuw-wachtwoord");
await fp.getByRole("button", { name: "Wachtwoord bewaren" }).click();
await fp.locator("[data-reset-done]").waitFor();
await shot(fp, "4-wachtwoord-aangepast");

// Tom was aangemeld in een ander venster: die sessie is nu ongeldig.
await tp.goto(schoolUrl);
await tp.waitForURL(/\/login/);

await fp.getByRole("link", { name: "Aanmelden" }).click();
await fp.waitForURL(/\/login$/);
await shown(fp.getByLabel("E-mailadres")).fill(tom.email);
await shown(fp.getByLabel("Wachtwoord", { exact: true })).fill(tom.password);
await shown(fp.getByRole("button", { name: "Aanmelden" })).click();
await fp.getByText("Dat e-mailadres of wachtwoord klopt niet.").waitFor();
await shown(fp.getByLabel("Wachtwoord", { exact: true })).fill("een-heel-nieuw-wachtwoord");
await shown(fp.getByRole("button", { name: "Aanmelden" })).click();
await fp.waitForURL(/\/scholen/);

// Dezelfde link werkt geen tweede keer.
const reuse = await newPage();
await reuse.goto(resetUrl);
await reuse.getByLabel("Nieuw wachtwoord").fill("nog-een-ander-wachtwoord");
await reuse.getByLabel("Nog een keer").fill("nog-een-ander-wachtwoord");
await reuse.getByRole("button", { name: "Wachtwoord bewaren" }).click();
await reuse.getByText("Deze link is verlopen of al gebruikt. Vraag een nieuwe aan.").waitFor();

// Een onbekend adres krijgt hetzelfde scherm te zien, maar er vertrekt geen mail.
const unknown = `niemand-${stamp}@example.com`;
await reuse.goto(`${base}/wachtwoord-vergeten`);
await reuse.getByLabel("E-mailadres").fill(unknown);
await reuse.getByRole("button", { name: "Stuur me een link" }).click();
await reuse.locator("[data-reset-sent]").waitFor();
await new Promise((resolve) => setTimeout(resolve, 1500));
assert.ok(!mailbox.mails.some((m) => m.to.includes(unknown)), "er vertrok een mail naar een onbekend adres");

await browser.close();
await mailbox.close();
await pushes.close();
console.log("Alle controles geslaagd.");
