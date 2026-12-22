// End-to-end controle van de opvang bij springuren: een klas met een leeg lesuur tussen twee lessen krijgt bij
// Toezichten een collega die ze opvangt, en die collega ziet het op Mijn dag.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/opvang.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
page.on("dialog", (d) => d.accept());
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const save = async () => {
  await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
  await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
};
const dialog = page.getByRole("dialog");
const paste = async (open, text, button, done) => {
  await page.getByRole("button", { name: open }).click();
  await dialog.getByLabel("Geplakte gegevens").fill(text);
  await dialog.getByRole("button", { name: button }).click();
  await dialog.getByText(done).waitFor();
  await dialog.getByRole("button", { name: "Sluiten" }).click();
};

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Olga Opvang");
await page.getByLabel("E-mailadres").fill(`olga-opvang-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("BuSO De Brug");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
// Zonder vakanties: deze test vult ze zelf in of rekent met de dagen die eraan komen.
await page.getByLabel("Vlaamse schoolvakanties").selectOption("0");
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = page.url();
await page.getByRole("button", { name: "Gegevens", exact: true }).click();

// 1. 1A heeft wiskunde bij Peeters en Nederlands bij Janssens. Peeters kan alleen maandag het 1ste lesuur,
// Janssens alleen maandag het 3de: dan heeft 1A maandag het 2de lesuur een springuur. Maes geeft 1C les en kan
// alleen maandag het 1ste lesuur, en het 2de liever niet: zij kan 1A dan opvangen. Wouters geeft 1D les en kan alleen
// maandag het 2de en 3de lesuur; 1D begint maandag pas het 3de lesuur: Wouters kan 1A ook opvangen, en neemt het over als Maes afwezig is.
await page.getByRole("button", { name: /^Lokalen/ }).click();
await paste("Importeren uit Excel of CSV", "Lokaal\tSoort\tPlaatsen\nK1\tKlas\t28\nK2\tKlas\t28", "2 rijen importeren", "2 lokalen toegevoegd");
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
await paste("Importeren uit Excel of CSV", "Vak\tLeerkracht\tKlas\tUren\nWiskunde\tPeeters\t1A\t1\nNederlands\tJanssens\t1A\t1\nFrans\tMaes\t1C\t1\nMuziek\tWouters\t1D\t1", "4 rijen importeren", "4 lesopdrachten toegevoegd");
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
const days = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag"];
const periodsOf = (day) => (day === "woensdag" ? [1, 2, 3, 4] : [1, 2, 3, 4, 5, 6, 7, 8]);
const away = (name, keep) => days.flatMap((day) => periodsOf(day).filter((p) => !(day === "maandag" && keep.includes(p))).map((p) => `${name}\t${day}\t${p}\tniet`));
const rows = [...away("Peeters", [1]), ...away("Janssens", [3]), ...away("Maes", [1, 2]), ...away("Wouters", [2, 3]), "Maes\tmaandag\t2\tliever niet", "1D\tmaandag\t1\tniet", "1D\tmaandag\t2\tniet"];
await paste("Beschikbaarheid importeren", ["Leerkracht, klas of lokaal\tDag\tLesuur\tSoort", ...rows].join("\n"), `${rows.length} rijen importeren`, `${rows.length} rijen beschikbaarheid toegevoegd`);
await save();

// 2. Rooster maken, bewaren en publiceren.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByLabel("Rekentijd").selectOption("snel");
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 90_000 });
await page.getByRole("button", { name: "Bewaren" }).click();
await page.getByRole("button", { name: "Publiceren" }).click();
await page.getByText("Gepubliceerd", { exact: true }).waitFor();

// 3. Bij Toezichten staat het springuur, nog zonder opvang. Peeters en Janssens kunnen dan niet; Maes en Wouters wel.
await page.goto(`${schoolUrl}/toezichten`);
const section = page.locator('[data-gap-covers="1"]');
await section.getByRole("heading", { name: "Opvang bij springuren" }).waitFor();
await section.getByText("Nog 1 springuur zonder opvang.").waitFor();
const gap = section.locator('[data-gap$="@0-1"]');
await gap.waitFor();
const select = page.getByLabel("Opvang 1A, Maandag, 2de lesuur");
const options = await select.locator("option").allInnerTexts();
assert.deepEqual(options.map((o) => o.split(":")[0]), ["Kies…", "Maes", "Wouters"], options.join(" | "));
assert.match(options[1], /geeft les net ervoor/);
assert.match(options[2], /geeft les net erna/);
await page.getByRole("button", { name: "Verdeel de opvang" }).click();
await page.locator('[data-gap-open="0"]').getByText("Elk springuur heeft opvang.").waitFor();
assert.equal(await select.evaluate((el) => el.selectedOptions[0].text), "Maes");
await shot("1-opvang");
await page.getByRole("button", { name: "Toezichten bewaren" }).click();
await page.getByRole("status").getByText("De toezichten zijn bewaard.").waitFor();

// 4. Na herladen staat de keuze er nog, en Mijn dag van Maes op een maandag toont de opvang.
await page.reload();
assert.equal(await page.getByLabel("Opvang 1A, Maandag, 2de lesuur").evaluate((el) => el.selectedOptions[0].text), "Maes");
const monday = (() => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7));
  return d.toISOString().slice(0, 10);
})();
await page.goto(`${schoolUrl}/mijn-dag?datum=${monday}`);
const who = page.getByLabel("Leerkracht", { exact: true });
const maes = await who.locator("option", { hasText: "Maes" }).getAttribute("value");
await page.goto(`${schoolUrl}/mijn-dag?datum=${monday}&leerkracht=${maes}`);
await page.getByText("Opvang 1A").waitFor();
await page.getByText("Springuur van de klas.").waitFor();
await shot("2-mijn-dag");

// 5. Maes is maandag afwezig: bij de vervangingen staat de opvang van 1A open, en "Vul de beste vervangers in"
// kiest Wouters (die dan geen les heeft). De les Frans van Maes blijft open: niemand anders kan dan. Wouters ziet de opvang op Mijn dag, Maes ziet wie overneemt.
await page.goto(`${schoolUrl}/vervangingen?datum=${monday}`);
await page.locator("[data-substitutions]").waitFor();
await page.getByLabel("Afwezige leerkracht toevoegen").selectOption({ label: "Maes" });
const covers = page.locator('[data-affected-covers="1"]');
await covers.getByRole("heading", { name: "Opvang bij springuren zonder iemand" }).waitFor();
const coverSelect = covers.getByLabel(/^Wie neemt de opvang over: 1A, 2de lesuur/);
const coverOptions = await coverSelect.locator("option").allInnerTexts();
assert.deepEqual(coverOptions.map((o) => o.split(":")[0]), ["Nog niet geregeld", "Niemand nodig", "Wouters"], coverOptions.join(" | "));
await page.getByRole("button", { name: "Vul de beste vervangers in" }).click();
await covers.locator('[data-decided="ja"]').waitFor();
assert.equal(await coverSelect.evaluate((el) => el.selectedOptions[0].text), "Wouters");
await shot("3-vervangingen");
await page.getByRole("button", { name: "Vervangingen bewaren" }).click();
await page.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();
await page.reload();
assert.equal(await page.getByLabel(/^Wie neemt de opvang over: 1A, 2de lesuur/).evaluate((el) => el.selectedOptions[0].text), "Wouters");
const wouters = await page.getByLabel("Afwezige leerkracht toevoegen").locator("option", { hasText: "Wouters" }).getAttribute("value");
await page.goto(`${schoolUrl}/mijn-dag?datum=${monday}&leerkracht=${wouters}`);
await page.getByText("Opvang 1A").waitFor();
await page.getByText("Springuur van de klas. Je neemt over van Maes.").waitFor();
await page.goto(`${schoolUrl}/mijn-dag?datum=${monday}&leerkracht=${maes}`);
await page.getByText("Je bent afwezig gemeld. Wouters neemt over.").waitFor();

assert.deepEqual(errors, []);
await browser.close();
console.log("Alle controles geslaagd.");
