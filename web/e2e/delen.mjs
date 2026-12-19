// End-to-end controle van het rooster voor ouders en leerlingen: een geheime link met het weekrooster van
// elke klas, zonder aanmelden. De school kiest of de namen van de leerkrachten erop staan, maakt een nieuwe
// link of zet ze uit. Op een telefoon staan de dagen onder elkaar.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/delen.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-delen-${stamp}@example.com`, password: "geheim-wachtwoord-1" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
const errors = [];

const ria = await (await browser.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
ria.on("pageerror", (e) => errors.push(e.message));
await ria.goto(`${base}/login?mode=registreren&next=/scholen`);
await ria.getByLabel("Naam").fill(owner.name);
await ria.getByLabel("E-mailadres").fill(owner.email);
await ria.getByLabel("Wachtwoord").fill(owner.password);
await ria.getByRole("button", { name: "Account maken" }).click();
await ria.waitForURL((url) => !url.pathname.startsWith("/login"));

// 1. Een school met de demogegevens. Ria maakt de link al voor er een rooster is.
await ria.getByLabel("Naam van de school").fill("De Linde");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
await ria.goto(`${schoolUrl}/team`);
const section = ria.locator("[data-public-timetable]");
await section.getByRole("button", { name: "Link maken" }).click();
await section.getByRole("status").getByText("De link is klaar.").waitFor();
const link = await ria.getByLabel("Link voor ouders en leerlingen").inputValue();
assert.match(link, /\/rooster\/[A-Za-z0-9_-]{32}$/);

const parent = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
parent.on("pageerror", (e) => errors.push(e.message));
await parent.goto(link);
await parent.locator("[data-public-picker]").getByRole("link", { name: "1A", exact: true }).click();
await parent.locator('[data-public-week="1A"]').waitFor();
await parent.locator("[data-public-empty]").waitFor();

// 2. Na het publiceren staat het rooster erop, met de namen van de leerkrachten.
await ria.goto(schoolUrl);
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();

await parent.reload();
const grid = parent.locator("[data-class-week]");
await grid.waitFor();
const lessons = grid.locator("td [data-picto]");
assert.ok((await lessons.count()) >= 20, `1A heeft lessen in de week (${await lessons.count()})`);
assert.match(await grid.innerText(), /(Mevr|Dhr)\. /, "de namen van de leerkrachten staan erop");
assert.equal(await parent.locator("[data-public-days]").isVisible(), false, "op een groot scherm geen dagenlijst");
await shot(parent, "delen-1-week");

// Een andere week: de maandag schuift een week op, en "Deze week" brengt terug.
const monday = await parent.locator("[data-public-monday]").getAttribute("data-public-monday");
await parent.getByRole("link", { name: "Volgende week" }).click();
await parent.waitForURL((url) => url.searchParams.has("week"));
const next = await parent.locator("[data-public-monday]").getAttribute("data-public-monday");
assert.equal((Date.parse(next) - Date.parse(monday)) / 86_400_000, 7);
await parent.getByRole("link", { name: "Deze week" }).click();
await parent.waitForURL((url) => !url.searchParams.has("week"));
await parent.locator(`[data-public-monday="${monday}"]`).waitFor();

// 3. Zonder de namen van de leerkrachten.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("De namen van de leerkrachten tonen").uncheck();
await ria.getByRole("status").getByText("De namen van de leerkrachten staan niet meer op het rooster.").waitFor();
await parent.reload();
await grid.waitFor();
assert.doesNotMatch(await grid.innerText(), /(Mevr|Dhr)\. /, "geen namen van leerkrachten meer");
assert.ok((await lessons.count()) >= 20);

// 4. Op een telefoon: de dagen onder elkaar.
const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true })).newPage();
await phone.goto(`${link}?klas=${new URL(parent.url()).searchParams.get("klas")}`);
const days = phone.locator("[data-public-days]");
await days.waitFor();
assert.equal(await phone.locator("[data-class-week]").isVisible(), false);
assert.ok((await days.locator("section").count()) >= 5);
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "de pagina past op de telefoon");
await shot(phone, "delen-2-telefoon");

// 5. Een nieuwe link: de oude werkt niet meer. Daarna zet Ria de link uit.
await ria.getByRole("button", { name: "Nieuwe link maken" }).click();
await ria.getByRole("status").getByText("Er is een nieuwe link. De vorige werkt niet meer.").waitFor();
const fresh = await ria.getByLabel("Link voor ouders en leerlingen").inputValue();
assert.notEqual(fresh, link);
// De pagina wordt gestreamd: een onbekende link toont "niet gevonden" (de status is dan al verstuurd).
const gone = async (url) => {
  await parent.goto(url);
  await parent.locator("[data-public-picker], h1").first().waitFor();
  return (await parent.getByText("Deze pagina is niet gevonden").count()) > 0;
};
assert.equal(await gone(link), true, "de oude link werkt niet meer");
assert.equal(await gone(fresh), false, "de nieuwe link werkt");
await ria.getByRole("button", { name: "Link uitzetten" }).click();
await ria.getByRole("status").getByText("De link werkt niet meer.").waitFor();
assert.equal(await gone(fresh), true, "de link staat uit");

assert.deepEqual(errors, []);
await browser.close();
console.log("Alle controles geslaagd.");
