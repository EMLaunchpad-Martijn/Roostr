// Toegankelijkheid: elke pagina van Roostr met axe-core nakijken op de regels van WCAG 2.1 A en AA
// (contrast, labels bij velden, namen van knoppen en links, koppen, taal van de pagina …).
// Een school met de demogegevens en een gepubliceerd rooster, zodat elke pagina iets toont.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/toegankelijkheid.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axeSource = await readFile(require.resolve("axe-core/axe.min.js"), "utf8");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-a11y-${stamp}@example.com`, password: "geheim-wachtwoord-1" };

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

/** De fouten van axe op de pagina die nu open staat (alleen het zichtbare deel: Next houdt vorige pagina's verborgen). */
async function scan(label) {
  await page.waitForLoadState("networkidle").catch(() => {});
  // Overgangen (een tabblad dat van kleur verandert, een les die invliegt) eerst laten uitlopen.
  await page.waitForTimeout(500);
  await page.addScriptTag({ content: axeSource });
  const result = await page.evaluate(async () => {
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")}: ${n.failureSummary?.split("\n")[1]?.trim() ?? ""}`) }));
  });
  return result.map((v) => ({ page: label, ...v }));
}

const problems = [];
const visit = async (label, url, ready) => {
  if (url) await page.goto(url);
  if (ready) await ready();
  const found = await scan(label);
  if (found.length > 0 && shots) await page.screenshot({ path: `${shots}/a11y-${label.replace(/\W+/g, "-")}.png` });
  problems.push(...found);
};

await visit("startpagina", `${base}/`);
await visit("aanmelden", `${base}/login`);
await visit("privacy", `${base}/privacy`);
await visit("hulp", `${base}/hulp`);

await page.goto(`${base}/login?mode=registreren&next=/scholen`);
await page.getByLabel("Naam").fill(owner.name);
await page.getByLabel("E-mailadres").fill(owner.email);
await page.getByLabel("Wachtwoord").fill(owner.password);
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL((url) => !url.pathname.startsWith("/login"));
await visit("mijn scholen");

await page.getByLabel("Naam van de school").fill("De Brug");
await page.getByLabel(/Begin met de gegevens van de demoschool/).check();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
const school = page.url();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await visit("rooster (nieuw)");
await page.getByRole("button", { name: "Bewaren" }).click();
await page.getByRole("button", { name: "Publiceren" }).click();
await page.getByText("Gepubliceerd", { exact: true }).waitFor();
await visit("rooster (gepubliceerd)");
await page.getByRole("button", { name: "Kwaliteit", exact: true }).first().click();
await visit("kwaliteit");
await page.getByRole("button", { name: "Gegevens", exact: true }).first().click();
await page.getByRole("button", { name: /^Lesopdrachten/ }).waitFor();
await visit("gegevens");
// Elk soort gegevens: lesopdrachten, leerkrachten, klassen, lokalen, dagindeling …
const sections = page.getByRole("navigation", { name: "Soort gegevens" }).getByRole("button");
const sectionNames = (await sections.allInnerTexts()).map((t) => t.replace(/\s*\d+\s*$/, "").trim());
for (const name of sectionNames) {
  await page.getByRole("navigation", { name: "Soort gegevens" }).getByRole("button", { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).click();
  await visit(`gegevens: ${name}`);
}
// Het overzicht van de beschikbaarheid van iedereen, met de namen van één lesuur open.
await page.getByRole("navigation", { name: "Soort gegevens" }).getByRole("button", { name: /^Leerkrachten/ }).click();
await page.getByRole("button", { name: "Overzicht van de beschikbaarheid" }).click();
await page.locator("[data-availability-overview]").getByRole("button", { name: /^Maandag, lesuur 1: / }).click();
await page.locator("[data-slot-details]").waitFor();
await visit("overzicht van de beschikbaarheid");
await page.getByRole("button", { name: "Sluiten" }).click();

// Een afwezige leerkracht, zodat de vervangingen iets tonen.
await page.goto(`${school}/vervangingen`);
await page.getByLabel("Afwezige leerkracht toevoegen").selectOption({ index: 1 });
await page.locator("[data-absent]").first().waitFor();
await visit("vervangingen met een afwezige");
await page.getByRole("button", { name: "Vervangingen bewaren" }).click();
await page.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();

for (const [label, path] of [
  ["mijn dag", "mijn-dag"],
  ["waar is wie", "waar"],
  ["dagplanning", "dagplanning"],
  ["vervangingen", "vervangingen"],
  ["lesuitval", "vervangingen/overzicht"],
  ["toezichten", "toezichten"],
  ["begeleiding", "begeleiding"],
  ["stages", "stages"],
  ["overleg", "overleg"],
  ["lokalen", "lokalen"],
  ["klassenraden", "klassenraden"],
  ["oudercontact", "oudercontact"],
  ["examens", "examens"],
  ["jaarkalender", "kalender"],
  ["lessen tellen", "lessen"],
  ["vorige versies", "gegevens/geschiedenis"],
  ["lesverdeling", "lesverdeling"],
  ["team", "team"],
  ["meldingen", "meldingen"],
  ["mijn week", "mijn-dag/week"],
  ["toetsen", "toetsen"],
]) {
  await visit(label, `${school}/${path}`, () => page.locator("main").first().waitFor());
}
await visit("mijn account", `${base}/account`, () => page.locator("main").first().waitFor());

// De pagina van een wenslink, zonder aanmelden (op de breedte van een telefoon).
await page.goto(`${school}/team`);
await page.locator("[data-wish-links]").getByRole("button", { name: /^Maak een wenslink voor / }).first().click();
const wishUrl = await page.locator("[data-wish-links]").getByLabel(/^Wenslink van /).first().inputValue();
const guest = await browser.newContext({ viewport: { width: 390, height: 844 } });
const guestPage = await guest.newPage();
await guestPage.goto(wishUrl);
await guestPage.getByRole("button", { name: "Doorgeven aan de roostermaker" }).waitFor();
assert.ok(
  await guestPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  "de pagina van een wenslink past op een telefoon zonder opzij te scrollen",
);
await guestPage.addScriptTag({ content: axeSource });
const wishProblems = await guestPage.evaluate(async () => {
  const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] });
  return r.violations.map((v) => ({ page: "wenslink", id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) }));
});
problems.push(...wishProblems);
await guest.close();

// Het digibord en het deurbordje, zonder aanmelden.
await page.goto(`${school}/dagplanning`);
await page.locator("[data-class-screen-link] summary").click();
await page.getByRole("button", { name: "Link maken" }).click();
const screenUrl = await page.getByLabel("Link voor het digibord").inputValue();
const board = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
for (const [label, url] of [
  ["digibord: kiezen", screenUrl.replace(/\?.*$/, "")],
  ["digibord", screenUrl],
  ["deurbordje", "lokaal"],
]) {
  if (url === "lokaal") {
    await board.goto(screenUrl.replace(/\?.*$/, ""));
    await board.locator("[data-room-picker] a").first().click();
    await board.locator("[data-room-screen]").waitFor();
  } else await board.goto(url);
  await board.addScriptTag({ content: axeSource });
  const found = await board.evaluate(async () => {
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) }));
  });
  problems.push(...found.map((v) => ({ page: label, ...v })));
}

// Het rooster voor ouders en leerlingen, zonder aanmelden: kiezen en het weekrooster van een klas.
await page.goto(`${school}/team`);
await page.locator("[data-public-timetable]").getByRole("button", { name: "Link maken" }).click();
const publicUrl = await page.getByLabel("Link voor ouders en leerlingen").inputValue();
for (const [label, klas] of [["ouders: kiezen", false], ["ouders: weekrooster", true]]) {
  await board.goto(publicUrl);
  if (klas) {
    await board.locator("[data-public-picker] a").first().click();
    await board.locator("[data-public-week]").waitFor();
  }
  await board.addScriptTag({ content: axeSource });
  const found = await board.evaluate(async () => {
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) }));
  });
  problems.push(...found.map((v) => ({ page: label, ...v })));
}

// Op een telefoon: het rooster met één dag en een keuzelijst, Mijn dag en Waar is wie.
const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await context.storageState() })).newPage();
for (const [label, url] of [
  ["telefoon: rooster", school],
  ["telefoon: mijn dag", `${school}/mijn-dag`],
  ["telefoon: waar is wie", `${school}/waar`],
]) {
  await phone.goto(url);
  await phone.locator("main, [data-day-switch]").first().waitFor();
  await phone.waitForTimeout(500);
  await phone.addScriptTag({ content: axeSource });
  const found = await phone.evaluate(async () => {
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) }));
  });
  problems.push(...found.map((v) => ({ page: label, ...v })));
}

for (const p of problems) console.log(`✗ ${p.page}: ${p.id} (${p.impact}) ${p.help}\n    ${p.nodes.join("\n    ")}`);
await browser.close();
assert.deepEqual(
  problems.map((p) => `${p.page}: ${p.id}`),
  [],
  "geen fouten tegen WCAG 2.1 A en AA",
);
console.log("Toegankelijkheid: geen fouten tegen WCAG 2.1 A en AA op de nagekeken pagina's.");
