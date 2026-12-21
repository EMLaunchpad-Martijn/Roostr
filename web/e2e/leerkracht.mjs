// End-to-end controle van leerkrachten met een eigen account: "Mijn rooster",
// zelf wensen doorgeven, en de roostermaker die ze overneemt of niet.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/leerkracht.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { hydrated } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-lk-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
// Dezelfde familienaam als "Mevr. Peeters" uit de demoschool: wordt vanzelf gekoppeld.
const katrien = { name: "Katrien Peeters", email: `katrien-${stamp}@example.com`, password: "geheim-wachtwoord-2" };
const tom = { name: "Tom Leerkracht", email: `tom-lk-${stamp}@example.com`, password: "geheim-wachtwoord-3" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });

async function signUp(person, next = "/scholen") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await page.goto(`${base}/login?mode=registreren&next=${encodeURIComponent(next)}`);
  await page.getByLabel("Naam").fill(person.name);
  await page.getByLabel("E-mailadres").fill(person.email);
  await page.getByLabel("Wachtwoord").fill(person.password);
  await page.getByRole("button", { name: "Account maken" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

// 1. Ria maakt een school met de demogegevens en publiceert een rooster.
const ria = await signUp(owner);
await ria.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
assert.equal(await ria.getByRole("button", { name: "Mijn rooster" }).count(), 0, "de roostermaker is geen leerkracht");
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();

// 2. Twee leerkrachten uitnodigen.
async function invite(email) {
  await ria.goto(`${schoolUrl}/team`);
  await ria.getByLabel("E-mailadres").fill(email);
  await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
  const row = ria.locator("li, tr", { hasText: email }).last();
  await row.waitFor();
  return row.locator("code").innerText();
}
const linkKatrien = await invite(katrien.email);
const linkTom = await invite(tom.email);

// 3. Katrien aanvaardt: haar naam past bij één leerkracht, dus ze begint bij haar eigen rooster.
const kp = await signUp(katrien, new URL(linkKatrien).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
await kp.getByRole("button", { name: "Mijn rooster", pressed: true }).waitFor();
await kp.getByRole("heading", { name: "Mevr. Peeters" }).waitFor();
assert.ok((await kp.locator("[data-lesson]").count()) >= 8, "haar lessen staan in het rooster");
await shot(kp, "1-mijn-rooster");

// 4. Tom heeft een naam die bij geen leerkracht past: nog geen eigen rooster.
const tp = await signUp(tom, new URL(linkTom).pathname);
await tp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await tp.waitForURL(/\/scholen\/[^/]+$/);
await tp.getByRole("tab", { name: "Klassen" }).waitFor();
assert.equal(await tp.getByRole("button", { name: "Mijn rooster" }).count(), 0);

// 5. Ria koppelt Tom aan Dhr. Janssens; Katrien staat al gekoppeld.
await ria.goto(`${schoolUrl}/team`);
assert.equal(await ria.getByLabel(`Leerkracht in het rooster voor ${katrien.name}`).inputValue(), "peeters");
await ria.getByLabel(`Leerkracht in het rooster voor ${tom.name}`).selectOption({ label: "Dhr. Janssens" });
await ria.getByLabel(`Leerkracht in het rooster voor ${tom.name}`).and(ria.locator(":not([disabled])")).waitFor();
await shot(ria, "2-team");
await tp.reload();
await tp.getByRole("button", { name: "Mijn rooster", pressed: true }).waitFor();
await tp.getByRole("heading", { name: "Dhr. Janssens" }).waitFor();
// Een leerkracht kan zelf niemand koppelen.
await tp.goto(`${schoolUrl}/team`);
assert.equal(await tp.getByLabel(/Leerkracht in het rooster voor/).count(), 0);
await tp.goto(schoolUrl);

// 6. Ria kiest een periode om wensen door te geven. Eerst een die nog moet beginnen:
// de leerkracht leest vanaf wanneer het kan en kan nu niets doorgeven.
const dayFromNow = (days) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels" }).format(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
async function setPeriod(from, until) {
  await ria.goto(`${schoolUrl}/team`);
  await hydrated(ria.getByRole("button", { name: "Periode bewaren" }));
  await ria.getByLabel("Eerste dag").fill(dayFromNow(from));
  await ria.getByLabel("Laatste dag").fill(dayFromNow(until));
  await ria.getByRole("button", { name: "Periode bewaren" }).click();
  await ria.getByRole("status").getByText("De periode is bewaard.").waitFor();
}
await ria.goto(`${schoolUrl}/team`);
const setting = ria.locator("[data-wish-period-setting]");
await setting.locator('[data-wish-period-state="altijd"]').waitFor();
await setting.getByText("Deze server verstuurt geen e-mail.").waitFor();
await setting.locator('[data-wish-progress="0/2"]').getByText("0 van de 2 leerkrachten met een account of wenslink gaven wensen door.").waitFor();
// De laatste dag kan niet voor de eerste liggen.
await hydrated(ria.getByRole("button", { name: "Periode bewaren" }));
await ria.getByLabel("Eerste dag").fill(dayFromNow(5));
await ria.getByLabel("Laatste dag").fill(dayFromNow(2));
await ria.getByRole("button", { name: "Periode bewaren" }).click();
await setting.getByRole("alert").getByText("De laatste dag ligt voor de eerste dag.").waitFor();
await setPeriod(7, 14);
await setting.locator('[data-wish-period-state="nog_niet"]').getByText(/^Leerkrachten kunnen wensen doorgeven vanaf /).waitFor();
await kp.reload();
assert.equal(await kp.locator("[data-wish-call]").count(), 0, "voor de periode begint, krijgt de leerkracht geen oproep");
await kp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
await kp.locator('[data-wish-period="dicht"]').getByText(/^Je kan wensen doorgeven vanaf /).waitFor();
assert.equal(await kp.getByRole("button", { name: "Doorgeven aan de roostermaker" }).count(), 0, "buiten de periode valt er niets door te geven");
assert.ok(await kp.getByRole("button", { name: "Maandag, lesuur 1: vrij" }).isDisabled(), "de lesuren staan vast");
await shot(kp, "3a-periode-nog-niet-begonnen");
await kp.getByRole("dialog").getByRole("button", { name: "Sluiten" }).click();

// Nu loopt de periode: beide leerkrachten krijgen een oproep, en Ria ziet wie nog niets doorgaf.
await setPeriod(-1, 3);
await setting.locator('[data-wish-period-state="open"]').getByText(/^Leerkrachten kunnen nu wensen doorgeven, tot en met .* Nog 3 dagen\.$/).waitFor();
await setting.getByText("Nog niet: Dhr. Janssens, Mevr. Peeters.").waitFor();
assert.equal(await setting.getByRole("button", { name: "Herinnering sturen" }).count(), 0, "zonder mailserver is er geen herinnering");
await shot(ria, "3b-periode-instellen");
await tp.reload();
await tp.locator("[data-wish-call]").getByText(/^Je kan wensen doorgeven tot en met .* Nog 3 dagen\.$/).waitFor();
// Tom opent zijn wensen terwijl het nog kan, maar stuurt ze nog niet door.
await tp.locator("[data-wish-call]").getByRole("button", { name: "Mijn wensen doorgeven" }).click();
await tp.locator('[data-wish-period="open"]').waitFor();
await tp.getByRole("button", { name: "Donderdag, lesuur 8: vrij" }).click();

// Katrien geeft door dat ze maandag de eerste twee lesuren niet kan.
await kp.reload();
await kp.locator("[data-wish-call]").waitFor();
await shot(kp, "3c-oproep");
await kp.locator("[data-wish-call]").getByRole("button", { name: "Mijn wensen doorgeven" }).click();
const mine = kp.getByRole("dialog");
assert.ok(await mine.getByRole("button", { name: "Doorgeven aan de roostermaker" }).isDisabled(), "zonder wijziging valt er niets door te geven");
await mine.getByRole("button", { name: "Maandag, lesuur 1: vrij" }).click();
await mine.getByRole("button", { name: "Maandag, lesuur 2: vrij" }).click();
await mine.getByLabel(/Uitleg voor de roostermaker/).fill("Op maandagochtend breng ik de kinderen naar school.");
await shot(kp, "3-mijn-wensen");
await mine.getByRole("button", { name: "Doorgeven aan de roostermaker" }).click();
await mine.waitFor({ state: "detached" });
await kp.locator("[data-wish-call]").waitFor({ state: "detached" });
await kp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
await kp.locator('[data-wish-status="nieuw"]').waitFor();
await kp.getByRole("button", { name: "Maandag, lesuur 1: niet beschikbaar" }).waitFor();
await kp.getByRole("dialog").getByRole("button", { name: "Sluiten" }).click();
assert.equal(await kp.locator("[data-wish-call]").count(), 0, "wie al iets doorgaf, krijgt geen oproep meer");
await ria.goto(`${schoolUrl}/team`);
await setting.locator('[data-wish-progress="1/2"]').getByText("1 van de 2 leerkrachten met een account of wenslink gaven in deze periode wensen door.").waitFor();
await setting.getByText("Nog niet: Dhr. Janssens.").waitFor();

// De periode is voorbij: Tom had zijn wensen nog openstaan, maar doorsturen lukt niet meer.
await setPeriod(-5, -1);
await setting.locator('[data-wish-period-state="voorbij"]').getByText(/Leerkrachten kunnen nu geen wensen meer doorgeven\.$/).waitFor();
await tp.getByRole("button", { name: "Doorgeven aan de roostermaker" }).click();
await tp.getByRole("dialog").getByRole("alert").getByText(/^Wensen doorgeven kon tot en met /).waitFor();
await shot(tp, "3d-te-laat");
await tp.reload();
assert.equal(await tp.locator("[data-wish-call]").count(), 0);
await tp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
await tp.locator('[data-wish-period="dicht"]').getByText(/^Wensen doorgeven kon tot en met /).waitFor();
assert.equal(await tp.getByRole("button", { name: "Doorgeven aan de roostermaker" }).count(), 0);
await tp.getByRole("dialog").getByRole("button", { name: "Sluiten" }).click();

// Ria haalt de periode weg: Tom kan weer altijd iets doorgeven.
await ria.getByRole("button", { name: "Periode weghalen" }).click();
await setting.locator('[data-wish-period-state="altijd"]').waitFor();
assert.equal(await ria.getByLabel("Eerste dag").inputValue(), "");
await tp.reload();
await tp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
assert.equal(await tp.locator("[data-wish-period]").count(), 0);
await tp.getByRole("button", { name: "Donderdag, lesuur 8: vrij" }).click();
await tp.getByRole("button", { name: "Doorgeven aan de roostermaker" }).click();
await tp.getByRole("dialog").waitFor({ state: "detached" });

// 7. Ria ziet beide, neemt die van Katrien over en die van Tom niet.
await ria.goto(schoolUrl);
await ria.locator('[data-wish-requests="2"]').getByRole("button", { name: "Bekijken" }).click();
const requests = ria.getByRole("dialog");
await requests.locator("[data-wish-period-planner]").getByText("Er is geen vaste periode: leerkrachten kunnen altijd wensen doorgeven.").waitFor();
const fromKatrien = requests.locator('[data-wish-request="Mevr. Peeters"]');
await fromKatrien.getByText("door Katrien Peeters").waitFor();
await fromKatrien.getByText("Op maandagochtend breng ik de kinderen naar school.").waitFor();
await fromKatrien.getByText("Gevraagd: 2 lesuren niet beschikbaar, 4 liever niet").waitFor();
await shot(ria, "4-wensen-bekijken");
await fromKatrien.getByRole("button", { name: "Overnemen", exact: true }).click();
await fromKatrien.waitFor({ state: "detached" });
await requests.locator('[data-wish-request="Dhr. Janssens"]').getByRole("button", { name: "Niet overnemen" }).click();
await requests.getByText("Alle wensen zijn behandeld.").waitFor();
await requests.getByRole("button", { name: "Sluiten" }).last().click();
assert.equal(await ria.locator("[data-wish-requests]").count(), 0, "de melding verdwijnt als alles behandeld is");

// De beschikbaarheid staat in de gegevens, en na herberekenen heeft Peeters maandagochtend vrij.
await ria.getByRole("button", { name: "Gegevens", exact: true }).click();
await ria.getByRole("button", { name: /^Leerkrachten/ }).click();
await ria.getByRole("button", { name: "2 u niet, 4 u liever niet" }).waitFor();
assert.equal(await ria.getByRole("button", { name: "Wijzigingen bewaren" }).count(), 0, "overnemen bewaart meteen");
await ria.getByRole("button", { name: "Rooster", exact: true }).first().click();
await ria.getByRole("button", { name: "Opnieuw berekenen" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("tab", { name: "Leerkrachten" }).click();
await ria.getByRole("button", { name: /^Mevr\. Peeters/ }).click();
const monday = ria.locator('[role=gridcell][data-slot="0-0"], [role=gridcell][data-slot="0-1"]');
assert.equal(await monday.count(), 2);
assert.equal(await monday.locator("[data-lesson]").count(), 0, "Peeters heeft maandag de eerste twee lesuren vrij");
await shot(ria, "5-na-overnemen");

// 8. Beide leerkrachten zien wat er met hun wensen gebeurd is.
await kp.reload();
await kp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
await kp.locator('[data-wish-status="overgenomen"]').waitFor();
await tp.reload();
await tp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
await tp.locator('[data-wish-status="geweigerd"]').waitFor();
await shot(tp, "6-niet-overgenomen");

// 9. Mevr. Maes heeft geen account: Ria stuurt haar een wenslink, Maes geeft zonder aanmelden door.
await ria.goto(`${schoolUrl}/team`);
const linkList = ria.locator("[data-wish-links]");
await linkList.getByRole("button", { name: "Maak een wenslink voor Mevr. Maes" }).click();
const maesLink = await linkList.getByLabel("Wenslink van Mevr. Maes", { exact: true }).inputValue();
assert.match(maesLink, /\/wensen\/[A-Za-z0-9_-]{32}$/);
await setting.locator('[data-wish-progress="2/3"]').getByText("2 van de 3 leerkrachten met een account of wenslink gaven wensen door.").waitFor();
await shot(ria, "7-wenslink");
const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await guest.goto(maesLink);
await guest.getByRole("heading", { name: "Wensen van Mevr. Maes" }).waitFor();
assert.equal(await guest.getByRole("button", { name: "Sluiten" }).count(), 0, "op de pagina valt er niets te sluiten");
await guest.getByRole("button", { name: "Dinsdag, lesuur 3: vrij" }).click();
await guest.getByLabel(/Uitleg voor de roostermaker/).fill("Dinsdag het derde uur heb ik logopedie op een andere school.");
await guest.getByRole("button", { name: "Doorgeven aan de roostermaker" }).click();
await guest.locator("[data-wish-sent]").waitFor();
await guest.locator('[data-wish-status="nieuw"]').waitFor();
await guest.getByRole("button", { name: "Dinsdag, lesuur 3: niet beschikbaar" }).waitFor();
await shot(guest, "7b-wensen-via-link");
// Er is een gepubliceerd rooster: Maes ziet via dezelfde link ook haar week, zonder begeleiding of leerlingen.
const guestWeek = guest.locator("[data-guest-week]");
await guestWeek.getByRole("heading", { name: /^Jouw week/ }).waitFor();
assert.equal(await guestWeek.locator("[data-week-day]").count(), 5);
assert.equal(await guestWeek.locator('[data-entry="begeleiding"]').count(), 0);
await guestWeek.getByRole("link", { name: "Volgende week" }).click();
await guest.getByRole("link", { name: "Terug naar deze week" }).waitFor();
assert.equal(await guest.locator("[data-guest-week] [data-week-day]").count(), 5);
assert.match(guest.url(), /\?week=volgende#jouw-week$/);
// Het rooster geldt ook volgende week (wat erin staat, hangt af van de datum: een vakantie kan).
await guest.locator("[data-guest-week] [data-week-summary]").waitFor();
await guestWeek.screenshot({ path: shots ? `${shots}/7b2-week-via-link.png` : undefined });
// Dezelfde week als agenda-abonnement, zonder account.
await guestWeek.locator("[data-guest-feed] summary").click();
const guestFeedUrl = await guestWeek.getByLabel("Link voor je agenda").inputValue();
assert.equal(guestFeedUrl, `${maesLink}/agenda.ics`);
const guestFeed = await fetch(guestFeedUrl);
assert.equal(guestFeed.status, 200);
assert.match(guestFeed.headers.get("content-type") ?? "", /text\/calendar/);
const guestIcs = await guestFeed.text();
assert.match(guestIcs, /BEGIN:VCALENDAR/);
assert.match(guestIcs, /Mevr\. Maes/);
// Een andere laatste letter (nooit dezelfde, anders blijft het de echte sleutel).
const fakeLink = `${maesLink.slice(0, -1)}${maesLink.endsWith("x") ? "y" : "x"}`;
assert.equal((await fetch(`${fakeLink}/agenda.ics`)).status, 404, "een verzonnen sleutel geeft niets");
await guest.goto(maesLink);
// Ria krijgt een melding, ook zonder dat Maes een account heeft.
await ria.goto(`${schoolUrl}/meldingen`);
await ria.getByText("Mevr. Maes gaf wensen door voor het rooster (via een wenslink). Bekijk ze bij Wensen van leerkrachten.").waitFor();
await ria.goto(schoolUrl);
await ria.locator('[data-wish-requests="1"]').getByRole("button", { name: "Bekijken" }).click();
const viaLink = ria.getByRole("dialog").locator('[data-wish-request="Mevr. Maes"]');
await viaLink.getByText("Dinsdag het derde uur heb ik logopedie op een andere school.").waitFor();
await viaLink.getByText(/, zonder account \(via een wenslink\)$/).waitFor();
await viaLink.getByRole("button", { name: "Overnemen", exact: true }).click();
await viaLink.waitFor({ state: "detached" });
await ria.getByRole("dialog").getByRole("button", { name: "Sluiten" }).last().click();
// Ria trekt de link in: daarna werkt hij niet meer.
await ria.goto(`${schoolUrl}/team`);
await linkList.getByRole("button", { name: "Intrekken: de wenslink van Mevr. Maes" }).click();
await linkList.getByRole("button", { name: "Maak een wenslink voor Mevr. Maes" }).waitFor();
await guest.reload();
await guest.getByText("Deze pagina is niet gevonden").waitFor();
assert.equal((await fetch(guestFeedUrl)).status, 404, "ook de agenda werkt niet meer");
// "Voor iedereen zonder account" maakt de ontbrekende links (niet voor Peeters en Janssens, die hebben een account).
await linkList.getByRole("button", { name: /^Maak wenslinks voor iedereen/ }).click();
await ria.locator('[data-wish-links="10"]').waitFor();
assert.equal(await linkList.getByRole("button", { name: "Maak een wenslink voor Mevr. Peeters" }).count(), 1);
// Kaartjes om af te drukken: een per link, met het adres en een QR-code, zonder de knoppen op papier.
const newMaesLink = await linkList.getByLabel("Wenslink van Mevr. Maes", { exact: true }).inputValue();
await linkList.getByRole("link", { name: "Kaartjes met QR-code om af te drukken" }).click();
await ria.locator('[data-wish-link-cards="10"]').waitFor();
const maesCard = ria.locator('[data-wish-link-card="Mevr. Maes"]');
assert.equal((await maesCard.locator("[data-wish-link-url]").innerText()).trim(), newMaesLink);
await maesCard.getByRole("img", { name: "QR-code met de wenslink van Mevr. Maes" }).waitFor();
assert.equal(await ria.locator('[data-wish-link-card="Mevr. Peeters"]').count(), 0, "Peeters heeft een account en geen link");
await shot(ria, "7c-wenslinks-afdrukken");
await ria.emulateMedia({ media: "print" });
assert.equal(await ria.getByRole("button", { name: "Kaartjes afdrukken" }).isVisible(), false);
const cardBoxes = await ria.locator("[data-wish-link-card]").evaluateAll((cards) => cards.slice(0, 2).map((c) => c.getBoundingClientRect().top));
assert.equal(cardBoxes[0], cardBoxes[1], "op papier staan twee kaartjes naast elkaar");
const cardsPdf = await ria.pdf({ preferCSSPageSize: true, printBackground: true, path: shots ? `${shots}/wenslinks-kaartjes.pdf` : undefined });
assert.equal(cardsPdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g)?.length, 2, "acht kaartjes per staande A4: tien kaartjes op twee bladen");
await ria.emulateMedia({ media: "screen" });
// Een tweede ronde: alleen wie nog geen wensen doorgaf (Maes deed het al).
await ria.getByRole("link", { name: "Wie nog geen wensen doorgaf (9)" }).click();
await ria.locator('[data-wish-link-cards="9"]').waitFor();
assert.equal(await ria.locator('[data-wish-link-card="Mevr. Maes"]').count(), 0);
assert.equal(await ria.getByRole("link", { name: "Wie nog geen wensen doorgaf (9)" }).getAttribute("aria-current"), "page");

// 10. Maes vraagt via haar (nieuwe) wenslink een account aan; Ria nodigt haar uit, en na het aanmelden
// staat Maes meteen aan haar rooster gekoppeld, ook al past haar naam bij geen enkele leerkracht.
const annick = { name: "Annick Verbruggen", email: `annick-${stamp}@example.com`, password: "geheim-wachtwoord-4" };
await guest.goto(newMaesLink);
const accountSection = guest.locator("[data-account-section]");
await accountSection.getByRole("heading", { name: "Een account voor Roostr" }).waitFor();
await accountSection.getByLabel("E-mailadres voor je account").fill(annick.email);
await accountSection.getByRole("button", { name: "Account aanvragen" }).click();
await accountSection.locator('[data-account-request="nieuw"]').getByText(annick.email).waitFor();
await shot(guest, "8-account-aanvragen");
await ria.goto(`${schoolUrl}/meldingen`);
await ria.getByText("Mevr. Maes vraagt via de wenslink een account aan. Nodig uit of weiger bij Team.").waitFor();
await ria.goto(`${schoolUrl}/team`);
const accountRequest = ria.locator('[data-account-request="Mevr. Maes"]');
await accountRequest.getByText(annick.email).waitFor();
await accountRequest.scrollIntoViewIfNeeded();
await shot(ria, "8b-aanvraag-bij-team");
await accountRequest.getByRole("button", { name: "Uitnodigen: de aanvraag van Mevr. Maes" }).click();
await ria.locator("[data-account-invited]").getByText(annick.email).waitFor();
// Maes ziet op haar wenspagina nu de knop om haar account te maken.
await guest.reload();
await guest.locator('[data-account-request="uitgenodigd"]').waitFor();
const signUpHref = await guest.getByRole("link", { name: "Maak je account" }).getAttribute("href");
const invitePath = new URL(signUpHref, base).searchParams.get("next");
assert.match(invitePath, /^\/uitnodiging\/[^/]+$/);
const ap = await signUp(annick, invitePath);
await ap.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await ap.waitForURL(/\/scholen\/[^/]+$/);
await ap.getByRole("button", { name: "Mijn rooster", pressed: true }).waitFor();
await ap.getByRole("heading", { name: "Mevr. Maes" }).waitFor();
await shot(ap, "8c-account-gekoppeld");
// De wenspagina biedt geen account meer aan, en bij Team staat de aanvraag niet meer.
await guest.reload();
await guest.getByRole("heading", { name: "Wensen van Mevr. Maes" }).waitFor();
assert.equal(await guest.locator("[data-account-section]").count(), 0, "Maes heeft nu een account");
await ria.reload();
assert.equal(await ria.locator('[data-account-request="Mevr. Maes"]').count(), 0);
assert.equal(await ria.getByLabel(`Leerkracht in het rooster voor ${annick.name}`).inputValue(), "maes");

// 11. Het hele team in één keer: Ria plakt een gebruikerslijst uit het schoolplatform. Leerlingen vallen weg,
// Jacobs wordt vanzelf herkend, de nieuwe collega koppelt Ria zelf aan Dhr. Willems, en Katrien werkt al mee.
const nieuw = { name: "Wim Nieuwkomer", email: `wim-${stamp}@example.com`, password: "geheim-wachtwoord-5" };
const teamInvite = ria.locator("[data-team-invite]");
await hydrated(teamInvite.getByRole("button", { name: "Uitnodigingen voorbereiden" }));
await teamInvite.getByLabel("Lijst met namen en adressen").fill(
  [
    "Voornaam;Naam;Basisrol;E-mail",
    `Lien;Jacobs;Leerkracht;lien-${stamp}@example.com`,
    `Jonas;De Vos;Leerling;jonas-${stamp}@example.com`,
    `Wim;Nieuwkomer;Leerkracht;${nieuw.email}`,
    "Zonder;Adres;Leerkracht;",
    `Katrien;Peeters;Leerkracht;${katrien.email}`,
  ].join("\n"),
);
await teamInvite.getByRole("button", { name: "Uitnodigingen voorbereiden" }).click();
await teamInvite.locator('[data-team-invite-rows="3"]').waitFor();
await teamInvite.getByText("3 collega's gevonden, waarvan 1 bij een leerkracht in de gegevens. 1 leerling of ouder overgeslagen.").waitFor();
await teamInvite.locator('[data-team-invite-skipped="1"]').getByText("rij 5: Zonder Adres: geen e-mailadres").waitFor();
assert.equal(await teamInvite.getByLabel("Koppelen aan een leerkracht: Lien Jacobs").inputValue(), "jacobs");
assert.equal(await teamInvite.getByLabel("Koppelen aan een leerkracht: Katrien Peeters").inputValue(), "", "Peeters heeft al een account");
await teamInvite.getByLabel("Koppelen aan een leerkracht: Wim Nieuwkomer").selectOption({ label: "Dhr. Willems" });
await teamInvite.scrollIntoViewIfNeeded();
await shot(ria, "9-team-uitnodigen");
// Katrien werkt al mee: ze staat erin, maar niet aangevinkt.
assert.equal(await teamInvite.getByLabel("Mee uitnodigen: Katrien Peeters").isChecked(), false);
await teamInvite.getByText("(werkt al mee)").waitFor();
await teamInvite.getByRole("button", { name: "Nodig 2 collega's uit" }).click();
const inviteResult = teamInvite.locator("[data-team-invite-result]");
await inviteResult.getByText(/^2 uitnodigingen gemaakt\./).waitFor();
// De nieuwe collega maakt een account met de link en staat meteen aan Dhr. Willems gekoppeld.
const wimInvite = await ria.locator("li", { hasText: nieuw.email }).locator("code").innerText();
const wp = await signUp(nieuw, new URL(wimInvite).pathname);
await wp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await wp.waitForURL(/\/scholen\/[^/]+$/);
await wp.getByRole("button", { name: "Mijn rooster", pressed: true }).waitFor();
await wp.getByRole("heading", { name: "Dhr. Willems" }).waitFor();
await ria.reload();
assert.equal(await ria.getByLabel(`Leerkracht in het rooster voor ${nieuw.name}`).inputValue(), "willems");

await browser.close();
console.log("Alle controles geslaagd.");
