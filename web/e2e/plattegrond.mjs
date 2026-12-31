// End-to-end controle van de 3D-plattegrond: het model van BuSO Woudlucht kiezen voor een
// school met die naam, bewaren, een lokaal zoeken en aanklikken, zien wie er op een lesuur
// zit, en de plattegrond bewerken.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/plattegrond.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
// Software-WebGL, zodat de 3D-weergave ook zonder grafische kaart tekent.
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
page.on("dialog", (d) => d.accept());
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const save = async () => {
  await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
  await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
};
const openPlan = async () => {
  await page.getByRole("button", { name: "Plattegrond", exact: true }).click();
  await page.locator("[data-site-map] canvas").waitFor();
};

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Pia Plattegrond");
await page.getByLabel("E-mailadres").fill(`pia-plattegrond-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("BuSO Woudlucht");
await page.getByLabel(/Begin met de gegevens van de demoschool/).check();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);

// 1. Zonder plattegrond tekent Roostr een schets uit de lokalen, en biedt het model van de school aan.
await openPlan();
await page.getByText("Roostr tekende deze schets zelf").waitFor();
await page.getByRole("button", { name: /Gebruik het model van BuSO Woudlucht/ }).click();
await page.getByText("Deze plattegrond is een schets").waitFor();
await page.waitForFunction(() => Number(document.querySelector("[data-site-map]")?.dataset.rendered ?? 0) > 0);
await shot("plattegrond-campus");
await save();

// 2. Na herladen staat de plattegrond er nog, met alle lokalen erop.
await page.reload();
await openPlan();
const rooms = page.locator("[data-site-rooms] button");
await rooms.first().waitFor();
assert.ok((await rooms.count()) >= 8, "alle lokalen van de demoschool staan in de lijst");
assert.equal(await page.locator("[data-site-missing]").count(), 0);
await page.getByRole("button", { name: /^Sporthal\s+Sporthal$/ }).waitFor();

// 3. Zoeken en aanklikken: de verdieping gaat open en het lokaal krijgt uitleg.
await page.getByLabel("Waar is lokaal…").fill("labo");
assert.equal(await rooms.count(), 1);
await rooms.first().click();
const card = page.locator("[data-site-selected]");
await card.getByText(/Labo/).first().waitFor();
await card.getByText(/plaatsen/).waitFor();
assert.equal(await page.getByRole("button", { name: "Gelijkvloers", exact: true }).getAttribute("aria-pressed"), "true");
await page.getByLabel("Waar is lokaal…").fill("");

// 4. Rooster maken, dan per lesuur zien wie waar zit.
await page.getByRole("button", { name: "Rooster", exact: true }).click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText(/^(Beste rooster|Rooster) gevonden$/).waitFor({ timeout: 120_000 });
await openPlan();
await page.getByLabel("Dag").selectOption({ index: 1 });
await page.getByLabel("Lesuur").selectOption({ index: 0 });
await rooms.filter({ hasText: /^A101/ }).click();
await card.getByText(/^Maandag, 1e lesuur: /).waitFor();
await page.waitForTimeout(1200);
await shot("plattegrond-bezetting");
await card.getByRole("button", { name: "Rooster van dit lokaal" }).click();
await page.locator('nav[aria-label="Onderdelen"] [aria-current="page"]', { hasText: "Rooster" }).waitFor();

// 5. Bewerken: een gebouw hernoemen, een ruimte toevoegen en bewaren.
await openPlan();
await page.getByRole("button", { name: "Plattegrond bewerken" }).click();
await page.locator("[data-site-editor]").waitFor();
await page.locator('[data-site-building="Ateliers"] rect').first().click();
await page.getByLabel("Naam").fill("Praktijkgebouw");
await page.getByRole("button", { name: "Praktijkgebouw", exact: true }).click();
await page.getByRole("button", { name: /Ruimte toevoegen/ }).click();
await page.locator("[data-site-place-form]").waitFor();
await page.getByLabel("Opschrift").fill("Berging");
await page.locator('[data-site-place="Berging"]').waitFor();
await shot("plattegrond-bewerken");
await page.getByLabel("De plattegrond klopt met de school").click();
// Het vinkje verdwijnt zodra de plattegrond niet meer als schets staat; pas dan bewaren.
await page.getByLabel("De plattegrond klopt met de school").waitFor({ state: "detached" });
await save();
await page.reload();
await openPlan();
await page.getByText("Roostr tekende").waitFor({ state: "detached" });
assert.equal(await page.getByText("Deze plattegrond is een schets").count(), 0, "nagekeken: geen schets meer");
await page.locator("[data-site-rooms] button", { hasText: "Techniekklas" }).getByText("Praktijkgebouw").waitFor();

assert.deepEqual(errors, []);
const quality = await page.locator("[data-site-map]").getAttribute("data-quality");
await browser.close();
console.log(`plattegrond: alles in orde (weergave ${quality})`);
