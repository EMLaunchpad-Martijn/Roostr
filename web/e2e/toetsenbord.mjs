// Roostr met alleen het toetsenbord: aanmelden, een school maken, een rooster berekenen, een les verplaatsen en
// een venster openen en sluiten, zonder muis. Bij elke stap moet zichtbaar zijn waar de focus staat.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/toetsenbord.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Tine Toetsenbord", email: `tine-toetsenbord-${stamp}@example.com`, password: "geheim-wachtwoord-1" };

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });

/** Waar de focus nu staat: de naam zoals een gebruiker ze ziet, en of je ziet dat het element de focus heeft. */
const focused = () =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { name: "", tag: "body", visible: true, inDialog: false, inMain: false };
    const label = el.getAttribute("aria-label") || el.labels?.[0]?.innerText || el.innerText || el.getAttribute("value") || "";
    const style = getComputedStyle(el);
    const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
    return {
      name: label.replace(/\s+/g, " ").trim().slice(0, 80),
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute("type"),
      lesson: el.hasAttribute("data-lesson"),
      slot: el.getAttribute("data-slot") ?? el.closest("[data-slot]")?.getAttribute("data-slot") ?? null,
      visible: outline || style.boxShadow !== "none",
      inDialog: Boolean(el.closest("dialog")),
      inMain: Boolean(el.closest("main")),
    };
  });

const unseen = new Set();
/** Tab (of Shift+Tab) tot de focus op iets staat dat aan `match` voldoet. Elke stop moet zichtbaar focus tonen. */
async function tabTo(match, { max = 150, back = false, what = "het element" } = {}) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(back ? "Shift+Tab" : "Tab");
    const f = await focused();
    if (f.tag !== "body" && !f.visible) unseen.add(`${f.tag} "${f.name}"`);
    if (match(f)) return f;
  }
  throw new Error(`Met ${max} keer Tab niet bij ${what} geraakt.`);
}
const named = (text) => (f) => (text instanceof RegExp ? text.test(f.name) : f.name === text);

// 1. Een account maken.
await page.goto(`${base}/login?mode=registreren&next=/scholen`);
// Het formulier verschijnt pas na het laden van de scripts (de keuze aanmelden of registreren staat in de URL);
// zonder te wachten tabte de test in CI een keer 150 keer door een lege pagina.
await page.getByLabel("Naam").waitFor();
await tabTo(named("Naam"), { what: "Naam" });
await page.keyboard.type(owner.name);
await tabTo(named("E-mailadres"), { what: "E-mailadres" });
await page.keyboard.type(owner.email);
await tabTo(named("Wachtwoord"), { what: "Wachtwoord" });
await page.keyboard.type(owner.password);
await page.keyboard.press("Enter");
await page.waitForURL((url) => !url.pathname.startsWith("/login"));

// 2. Een school met de demogegevens. Eerst wachten tot Mijn scholen er staat (de URL verandert al voor de pagina).
await page.getByLabel("Naam van de school").waitFor();
await tabTo(named("Naam van de school"), { what: "Naam van de school" });
await page.keyboard.type("De Toets");
await tabTo((f) => f.type === "checkbox" && /demoschool/i.test(f.name), { what: "het vinkje voor de demoschool" });
await page.keyboard.press("Space");
await tabTo(named("School aanmaken"), { what: "School aanmaken" });
await page.keyboard.press("Enter");
await page.waitForURL(/\/scholen\/[^/]+$/);
await page.getByRole("button", { name: "Rooster maken" }).waitFor();
await page.waitForLoadState("networkidle");

// 3. De eerste Tab toont "Naar de inhoud"; Enter springt voorbij de navigatie (een twintigtal links).
await page.keyboard.press("Tab");
const skip = await focused();
assert.equal(skip.name, "Naar de inhoud", `eerste Tab: ${JSON.stringify(skip)}`);
assert.ok(skip.visible, "de link Naar de inhoud is zichtbaar als ze de focus heeft");
await shot("1-naar-de-inhoud");
await page.keyboard.press("Enter");
const afterSkip = await tabTo(() => true, { max: 1 });
assert.ok(afterSkip.inMain, `na Naar de inhoud staat de focus in de inhoud, niet op "${afterSkip.name}"`);

// 4. Een rooster berekenen.
await tabTo(named("Rooster maken"), { what: "Rooster maken" });
await page.keyboard.press("Enter");
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });

// 5. Een les kiezen met Enter, met Escape weer loslaten, en dan verplaatsen naar een leeg lesuur.
await tabTo((f) => f.lesson, { what: "een les" });
await page.keyboard.press("Enter");
await page.getByRole("button", { name: "Verplaatsen" }).waitFor();
await page.keyboard.press("Escape");
await page.getByRole("button", { name: "Verplaatsen" }).waitFor({ state: "detached" });
// Niet elke les kan naar een leeg lesuur (een blokuur, een volle dag): zoek een les die het kan.
const reachable = page.locator('[role=gridcell][tabindex="0"][data-target="goed"], [role=gridcell][tabindex="0"][data-target="minder"]');
let found = false;
for (let i = 0; i < 30 && !found; i++) {
  await page.locator("button[data-lesson]").nth(i).focus();
  await page.keyboard.press("Enter");
  await tabTo(named("Verplaatsen"), { what: "Verplaatsen" });
  await page.keyboard.press("Enter");
  await page.locator("[data-target]").first().waitFor();
  found = (await reachable.count()) > 0;
  if (!found) {
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Annuleren" }).waitFor({ state: "detached" });
  }
}
assert.ok(found, "een les die naar een leeg lesuur kan");
// Het lege lesuur zegt of de les er kan staan; Tab vindt het, vooruit of terug.
const empty = (f) => f.tag === "div" && /lesuur: kan hier($|,)/.test(f.name);
let target;
try {
  target = await tabTo(empty, { what: "een leeg lesuur waar de les kan staan" });
} catch {
  target = await tabTo(empty, { back: true, max: 300, what: "een leeg lesuur waar de les kan staan" });
}
await shot("2-leeg-lesuur");
await page.keyboard.press("Enter");
await page.locator(`[data-slot="${target.slot}"] [data-lesson]`).first().waitFor();
await shot("3-verplaatst");

// 6. Een venster: de focus springt erin en blijft erin, Escape sluit het en de focus keert terug.
await page.getByRole("button", { name: "Gegevens", exact: true }).first().focus();
await page.keyboard.press("Enter");
await tabTo(named("Hele school inlezen uit Excel"), { what: "Hele school inlezen uit Excel" });
await page.keyboard.press("Enter");
const dialog = page.getByRole("dialog");
await dialog.waitFor();
assert.ok((await focused()).inDialog, "bij het openen staat de focus in het venster");
for (let i = 0; i < 25; i++) {
  await page.keyboard.press("Tab");
  const f = await focused();
  assert.ok(f.inDialog || f.tag === "body", `Tab blijft in het venster (nu op ${f.tag} "${f.name}")`);
  if (f.tag !== "body" && !f.visible) unseen.add(`${f.tag} "${f.name}"`);
}
await shot("4-venster");
await page.keyboard.press("Escape");
await dialog.waitFor({ state: "detached" });
assert.equal((await focused()).name, "Hele school inlezen uit Excel", "na Escape staat de focus weer op de knop");

// 7. Ook een venster bij de leerkrachten: overdragen sluit met Escape.
await page.getByRole("navigation", { name: "Soort gegevens" }).getByRole("button", { name: /^Leerkrachten/ }).focus();
await page.keyboard.press("Enter");
await tabTo(named(/^Lessen van .* overdragen$/), { what: "Overdragen" });
await page.keyboard.press("Enter");
await page.locator("[data-transfer]").waitFor();
assert.ok((await focused()).inDialog, "de focus springt in het venster Overdragen");
await page.keyboard.press("Escape");
await page.locator("[data-transfer]").waitFor({ state: "detached" });

assert.deepEqual([...unseen], [], "elk element met de focus toont dat zichtbaar");
await browser.close();
console.log("Toetsenbord: aanmelden, school maken, rooster, les verplaatsen en vensters werken zonder muis.");
