// End-to-end controle van de goedkeuring: de roostermaker legt een versie voor,
// de directie schrijft opmerkingen, keurt af en later goed, en pas dan kan het
// rooster gepubliceerd worden. Drie gebruikers: beheerder, directie en leerkracht.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/goedkeuring.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-akkoord-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const head = { name: "Dirk Directeur", email: `dirk-akkoord-${stamp}@example.com`, password: "geheim-wachtwoord-2" };
const teacher = { name: "Lien Leerkracht", email: `lien-akkoord-${stamp}@example.com`, password: "geheim-wachtwoord-3" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });

async function signUp(person, next = "/scholen") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: shots ? 2 : 1 });
  const page = await context.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(`${base}/login?mode=registreren&next=${encodeURIComponent(next)}`);
  await page.getByLabel("Naam").fill(person.name);
  await page.getByLabel("E-mailadres").fill(person.email);
  await page.getByLabel("Wachtwoord").fill(person.password);
  await page.getByRole("button", { name: "Account maken" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}
const versions = (page) => page.getByRole("region", { name: "Versies" });
const status = (page, name) => versions(page).getByRole("button", { name: new RegExp(`^${name}`) }).locator("[data-status]");

// 1. Ria maakt een school, een rooster en bewaart het. Publiceren kan zoals altijd.
const ria = await signUp(owner);
await ria.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await versions(ria).getByRole("button", { name: "Publiceren" }).waitFor();
assert.equal(await versions(ria).locator("[data-publish-blocker]").count(), 0);

// 2. Dirk (directie) en Lien (leerkracht) uitnodigen.
async function invite(email, role) {
  await ria.goto(`${schoolUrl}/team`);
  await ria.getByLabel("E-mailadres").fill(email);
  await ria.locator("form").getByRole("combobox").selectOption(role);
  await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
  const row = ria.locator("li, tr", { hasText: email }).last();
  await row.locator("code").waitFor();
  return row.locator("code").innerText();
}
const linkDirk = await invite(head.email, "directie");
const linkLien = await invite(teacher.email, "leerkracht");
const dirk = await signUp(head, new URL(linkDirk).pathname);
await dirk.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await dirk.waitForURL(/\/scholen\/[^/]+$/);
const lien = await signUp(teacher, new URL(linkLien).pathname);
await lien.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await lien.waitForURL(/\/scholen\/[^/]+$/);
await lien.getByText("Er is nog geen gepubliceerd rooster.", { exact: true }).waitFor();

// 3. Een tweede tabblad van Ria staat nog open met de knop Publiceren, terwijl ze
//    in de instellingen goedkeuring verplicht maakt. De server weigert dan toch.
const stale = await ria.context().newPage();
await stale.goto(schoolUrl);
await versions(stale).getByRole("button", { name: "Publiceren" }).waitFor();
await ria.goto(`${schoolUrl}/team`);
const setting = ria.getByRole("checkbox", { name: /Een rooster moet goedgekeurd zijn/ });
await ria.getByText("Kunnen goedkeuren: Ria Roostermaker, Dirk Directeur.").waitFor();
await setting.check();
await setting.and(ria.locator(":not([disabled])")).waitFor();
await shot(ria, "goedkeuring-1-instelling");
await versions(stale).getByRole("button", { name: "Publiceren" }).click();
await stale.getByText("In deze school keurt de directie een rooster goed voor het gepubliceerd wordt.").first().waitFor();
await stale.close();
// Dirk mag de instelling zien, maar niet wijzigen.
await dirk.goto(`${schoolUrl}/team`);
assert.ok(await dirk.getByRole("checkbox", { name: /Een rooster moet goedgekeurd zijn/ }).isDisabled());

// 4. Ria ziet waarom publiceren niet kan en vraagt goedkeuring, met een bericht erbij.
await ria.goto(schoolUrl);
await versions(ria).locator("[data-publish-blocker]").waitFor();
assert.equal(await versions(ria).getByRole("button", { name: "Publiceren" }).count(), 0);
await versions(ria).getByLabel("Opmerking").fill("Graag nakijken voor vrijdag.");
await versions(ria).getByRole("button", { name: "Goedkeuring vragen" }).click();
await status(ria, "Versie 1").waitFor();
assert.equal(await status(ria, "Versie 1").innerText(), "Wacht op goedkeuring");
await versions(ria).getByText("Graag nakijken voor vrijdag.").waitFor();
await shot(ria, "goedkeuring-2-gevraagd");

// 5. Dirk krijgt een melding, bekijkt 1B, schrijft daar een opmerking bij en keurt af.
await dirk.goto(schoolUrl);
const banner = dirk.locator("[data-approval-requests]");
await banner.waitFor();
assert.match(await banner.innerText(), /Het rooster "Versie 1" wacht op je goedkeuring\./);
assert.equal(await dirk.getByRole("button", { name: /berekenen|Rooster maken/ }).count(), 0, "directie berekent niet");
await dirk.getByRole("button", { name: /^1B/ }).click();
// Eerst een opmerking bij één les: Dirk klikt ze aan (verslepen kan hij niet) en schrijft erbij.
await dirk.locator("[data-comment-hint]").getByText("Klik op een les om er een opmerking bij te schrijven.").waitFor();
const firstLesson = dirk.locator("button[data-lesson]").first();
assert.equal(await firstLesson.getAttribute("draggable"), "false", "de directie verplaatst geen lessen");
await firstLesson.click();
await dirk.locator("[data-comment-hint]").getByText("Schrijf bij Versies een opmerking bij deze les.").waitFor();
const lessonBox = versions(dirk).locator("[data-about-lesson]");
await lessonBox.waitFor();
const lessonName = (await lessonBox.innerText()).replace(/^Gaat over /, "").trim();
assert.match(lessonName, /^.+ \(.*1B.*\), maandag het 1ste uur$/);
assert.ok(await lessonBox.getByRole("checkbox").isChecked(), "de opmerking gaat standaard over de gekozen les");
assert.equal(await versions(dirk).getByLabel("Gaat over het rooster van 1B").count(), 0);
await versions(dirk).getByLabel("Opmerking").fill("Liever niet het eerste uur op maandag.");
await versions(dirk).getByRole("button", { name: "Opmerking plaatsen" }).click();
await versions(dirk).locator("[data-note=opmerking]").getByRole("button", { name: lessonName, exact: true }).waitFor();
await firstLesson.locator("[data-noted]").waitFor();
assert.equal(await dirk.locator("[data-noted]").count(), 1, "alleen die ene les heeft een opmerking");
await shot(dirk, "goedkeuring-3a-opmerking-bij-les");
// De les weer loslaten; de volgende opmerking gaat over het hele weekrooster van 1B.
await firstLesson.click();
await lessonBox.waitFor({ state: "detached" });
await versions(dirk).getByLabel("Opmerking").fill("1B heeft op maandag te veel zware vakken na elkaar.");
await versions(dirk).getByLabel("Gaat over het rooster van 1B").check();
await versions(dirk).getByRole("button", { name: "Opmerking plaatsen" }).click();
await versions(dirk).locator("[data-note=opmerking]").getByRole("button", { name: "1B", exact: true }).waitFor();
// Afkeuren zonder reden kan niet.
await versions(dirk).getByRole("button", { name: "Afkeuren" }).click();
await versions(dirk).getByText("Schrijf erbij waarom je dit rooster afkeurt.").waitFor();
await versions(dirk).getByLabel("Opmerking").fill("Nog niet goed: zie mijn opmerking bij 1B.");
await versions(dirk).getByRole("button", { name: "Afkeuren" }).click();
await versions(dirk).locator("[data-note=afgekeurd]").waitFor();
assert.equal(await status(dirk, "Versie 1").innerText(), "Afgekeurd");
assert.equal(await banner.count(), 0, "de melding verdwijnt na de beslissing");
await shot(dirk, "goedkeuring-3-afgekeurd");

// 6. Ria leest de opmerking, klikt door naar 1B, past aan en legt een nieuwe versie voor.
await ria.reload();
assert.equal(await status(ria, "Versie 1").innerText(), "Afgekeurd");
await versions(ria).getByText("Nog niet goed: zie mijn opmerking bij 1B.").waitFor();
// De opmerking bij één les brengt haar naar die les: ze is aangeduid en draagt het teken van een opmerking.
await versions(ria).locator("[data-note=opmerking]").getByRole("button", { name: lessonName, exact: true }).click();
await ria.getByRole("heading", { name: "1B", exact: true }).waitFor();
// Staat die les in een blok, dan is het hele blok aangeduid: het teken staat alleen bij de les zelf.
const noted = ria.locator("button[data-lesson][aria-pressed=true]", { has: ria.locator("[data-noted]") });
await noted.waitFor();
assert.equal(await noted.count(), 1);
assert.equal(await ria.locator("[data-noted]").count(), 1);
assert.equal(await noted.evaluate((el) => el.closest("[role=gridcell]").dataset.slot), "0-0");
await shot(ria, "goedkeuring-3b-naar-de-les");
await ria.keyboard.press("Escape");
await versions(ria).locator("[data-note=opmerking]").getByRole("button", { name: "1B", exact: true }).click();
await ria.getByRole("heading", { name: "1B", exact: true }).waitFor();
await ria.getByRole("button", { name: "Opnieuw berekenen" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await versions(ria).getByRole("button", { name: /^Versie 2/ }).waitFor();
await versions(ria).getByLabel("Opmerking").fill("De zware vakken van 1B zijn gespreid.");
await versions(ria).getByRole("button", { name: "Goedkeuring vragen" }).click();
await status(ria, "Versie 2").waitFor();

// 7. Dirk keurt de nieuwe versie goed, terwijl een tweede tabblad van hem nog openstaat.
await dirk.reload();
assert.match(await dirk.locator("[data-approval-requests]").innerText(), /Het rooster "Versie 2" wacht op je goedkeuring\./);
await versions(dirk).getByRole("button", { name: /^Versie 2/ }).click();
await versions(dirk).getByText("De zware vakken van 1B zijn gespreid.").waitFor();
const dirkOld = await dirk.context().newPage();
await dirkOld.goto(schoolUrl);
await versions(dirkOld).getByRole("button", { name: /^Versie 2/ }).click();
await versions(dirkOld).getByRole("button", { name: "Goedkeuren" }).waitFor();
await versions(dirk).getByRole("button", { name: "Goedkeuren" }).click();
await versions(dirk).locator("[data-note=goedgekeurd]").waitFor();
assert.equal(await status(dirk, "Versie 2").innerText(), "Goedgekeurd");
// In het oude tabblad nog eens goedkeuren: de server zegt dat het al behandeld is.
await versions(dirkOld).getByRole("button", { name: "Goedkeuren" }).click();
await dirkOld.getByText(/een collega heeft deze versie intussen verder behandeld/).first().waitFor();
await dirkOld.close();
await shot(dirk, "goedkeuring-4-goedgekeurd");

// 8. Nu kan Ria publiceren. De afgekeurde versie kan dat nog altijd niet.
await ria.reload();
await versions(ria).getByRole("button", { name: /^Versie 1/ }).click();
await versions(ria).locator("[data-publish-blocker]").waitFor();
assert.equal(await versions(ria).getByRole("button", { name: "Publiceren" }).count(), 0);
await versions(ria).getByRole("button", { name: /^Versie 2/ }).click();
await versions(ria).getByRole("button", { name: "Publiceren" }).click();
await versions(ria).locator("[data-note=gepubliceerd]").waitFor();
assert.equal(await status(ria, "Versie 2").innerText(), "Gepubliceerd");
await shot(ria, "goedkeuring-5-gepubliceerd");

// 9. Lien ziet het gepubliceerde rooster, zonder het verloop van de goedkeuring.
await lien.reload();
await versions(lien).getByRole("button", { name: /^Versie 2/ }).waitFor();
assert.equal(await versions(lien).getByRole("button", { name: /^Versie 1/ }).count(), 0, "leerkracht ziet een afgekeurde versie");
assert.equal(await lien.locator("[data-approval]").count(), 0, "leerkracht ziet opmerkingen van de directie");
assert.ok(!(await lien.content()).includes("zware vakken"), "opmerkingen lekken naar de leerkracht");
assert.ok((await lien.locator("[data-lesson]").count()) > 10);

// 10. Een nieuwe versie publiceren zonder goedkeuring kan niet; de oude blijft gepubliceerd.
await ria.getByRole("button", { name: "Opnieuw berekenen" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await versions(ria).getByRole("button", { name: /^Versie 3/ }).waitFor();
assert.equal(await versions(ria).getByRole("button", { name: "Publiceren" }).count(), 0);
// Aanvragen en weer intrekken.
await versions(ria).getByRole("button", { name: "Goedkeuring vragen" }).click();
await status(ria, "Versie 3").waitFor();
await versions(ria).getByRole("button", { name: "Aanvraag intrekken" }).click();
await versions(ria).locator("[data-note=ingetrokken]").waitFor();
assert.equal(await status(ria, "Versie 3").count(), 0, "terug een concept");
assert.equal(await status(ria, "Versie 2").innerText(), "Gepubliceerd");

await browser.close();
console.log("Alle controles geslaagd.");
