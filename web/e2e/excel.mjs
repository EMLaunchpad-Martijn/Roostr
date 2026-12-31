// End-to-end controle van Excel: een hele school inlezen uit één werkmap, gegevens
// en rooster downloaden als .xlsx, en wat Roostr zelf schrijft weer inlezen.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/excel.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { strFromU8, unzipSync } from "fflate";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const fixture = new URL("../src/lib/fixtures/school.xlsx", import.meta.url).pathname;
const xlsFixture = new URL("../src/lib/fixtures/school.xls", import.meta.url).pathname;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
page.on("dialog", (d) => d.accept());

const count = async (section) => {
  const text = await page.getByRole("navigation", { name: "Soort gegevens" }).getByRole("button", { name: new RegExp(`^${section}`) }).innerText();
  return Number(text.replace(/\D+/g, ""));
};
async function newSchool(name) {
  await page.goto(`${base}/scholen`);
  await page.getByLabel("Naam van de school").fill(name);
  await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
  await page.getByRole("button", { name: "School aanmaken" }).click();
  await page.waitForURL(/\/scholen\/[^/]+$/);
  await page.getByRole("button", { name: "Gegevens", exact: true }).click();
}
const save = async () => {
  await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
  await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
};

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Els Excel");
await page.getByLabel("E-mailadres").fill(`els-excel-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await newSchool("Middenschool Het Rekenblad");

// 1. Een werkmap van de school: Roostr herkent de tabbladen en zegt wat het ermee doet.
await page.getByRole("button", { name: "Hele school inlezen uit Excel" }).click();
const dialog = page.getByRole("dialog");
await dialog.getByLabel("Excel-werkmap").setInputFiles(fixture);
const plan = dialog.locator("[data-workbook-plan]");
await plan.waitFor();
const planRows = await plan.locator("tbody tr").evaluateAll((rows) => rows.map((r) => [...r.cells].map((c) => c.innerText.trim())));
assert.deepEqual(planRows, [
  ["Lokalen", "Lokalen", "4"],
  ["Personeel", "Leerkrachten", "3"],
  ["Klassen", "Klassen", "2"],
  ["Opdrachten 1ste graad", "Lesopdrachten", "6"],
  ["Afwezigheden", "Beschikbaarheid", "4"],
  ["Info", "Niet herkend, wordt overgeslagen", "2"],
]);
await shot("excel-1-herkend");
await dialog.getByRole("button", { name: "19 rijen inlezen" }).click();
const done = dialog.locator("[data-workbook-result]");
await done.waitFor();
assert.deepEqual((await done.innerText()).split("\n"), [
  "Lokalen: 4 toegevoegd",
  "Leerkrachten: 3 toegevoegd",
  "Klassen: 2 toegevoegd",
  "Lesopdrachten: 5 toegevoegd",
  "Beschikbaarheid: 3 toegevoegd",
]);
await dialog.getByText("Opdrachten 1ste graad, rij 7: overgeslagen: aantal uren is geen getal tussen 1 en 40").waitFor();
await dialog.getByText("Personeel, rij 4: lokaal Zolder bestaat niet, dus niet ingevuld").waitFor();
await shot("excel-2-ingelezen");
await dialog.getByRole("button", { name: "Sluiten" }).click();
assert.deepEqual([await count("Lesopdrachten"), await count("Leerkrachten"), await count("Klassen"), await count("Lokalen")], [5, 3, 2, 4]);

// Wat er in de werkmap stond, staat nu in de schermen: eigen lokaal, deeltijds, beschikbaarheid.
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
const claes = page.locator("tbody tr", { has: page.locator('input[value="Claes"]') });
await claes.getByRole("button", { name: "8 u niet" }).waitFor();
await shot("excel-3-leerkrachten");
await save();

// 2. Hetzelfde bestand nog eens via "Importeren uit Excel of CSV": het juiste tabblad staat klaar.
await page.getByRole("button", { name: /^Lokalen/ }).click();
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
await dialog.getByLabel("Excel- of CSV-bestand").setInputFiles(fixture);
await dialog.locator("[data-workbook]").waitFor();
assert.equal(await dialog.getByLabel("Tabblad").evaluate((el) => el.selectedOptions[0].text), "Lokalen");
await shot("excel-4-tabblad");
await dialog.getByRole("button", { name: "4 rijen importeren" }).click();
await dialog.getByText("0 lokalen toegevoegd").waitFor();
await dialog.getByText("Rij 2: A101 bestaat al").waitFor();
await dialog.getByRole("button", { name: "Sluiten" }).click();

// Een oud .xls-bestand leest ook: hetzelfde tabblad staat klaar. Een kapot .xls krijgt een duidelijke melding.
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
await dialog.getByLabel("Excel- of CSV-bestand").setInputFiles(xlsFixture);
await dialog.locator("[data-workbook]").waitFor();
assert.equal(await dialog.getByLabel("Tabblad").evaluate((el) => el.selectedOptions[0].text), "Lokalen");
await dialog.getByRole("button", { name: "4 rijen importeren" }).click();
await dialog.getByText("Rij 2: A101 bestaat al").waitFor();
await dialog.getByRole("button", { name: "Sluiten" }).click();
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
await dialog.getByLabel("Excel- of CSV-bestand").setInputFiles({
  name: "oud.xls",
  mimeType: "application/vnd.ms-excel",
  buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
});
await dialog.getByText(/Roostr kon dit oude Excel-bestand niet lezen/).waitFor();
// En een CSV-bestand werkt nog zoals voorheen.
await dialog.getByLabel("Excel- of CSV-bestand").setInputFiles({
  name: "lokalen.csv",
  mimeType: "text/csv",
  buffer: Buffer.from("\uFEFFLokaal;Soort;Plaatsen\r\nB201;klas;26\r\n", "utf8"),
});
await dialog.getByRole("button", { name: "1 rij importeren" }).click();
await dialog.getByText("1 lokaal toegevoegd").waitFor();
await dialog.getByRole("button", { name: "Sluiten" }).click();

// 3. Beschikbaarheid plakken bij de leerkrachten.
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
await page.getByRole("button", { name: "Beschikbaarheid importeren" }).click();
await dialog.getByLabel("Geplakte gegevens").fill("Leerkracht\tDag\tLesuur\tSoort\nWillems\tVrijdag\t7-8\tLiever niet\nPeeters\tDonderdag\t1\t");
await dialog.getByRole("button", { name: "2 rijen importeren" }).click();
await dialog.getByText("2 rijen beschikbaarheid toegevoegd").waitFor();
await dialog.getByRole("button", { name: "Sluiten" }).click();
await save();

// 4. Alles downloaden als Excel en in een nieuwe, lege school weer inlezen: niets gaat verloren.
const dataDownload = page.waitForEvent("download");
await page.getByRole("button", { name: "Gegevens downloaden als Excel" }).click();
const dataFile = await (await dataDownload).path();
const names = strFromU8(unzipSync(new Uint8Array(await readFile(dataFile)))["xl/workbook.xml"]);
for (const name of ["Over dit bestand", "Lesopdrachten", "Leerkrachten", "Klassen", "Lokalen", "Beschikbaarheid"]) assert.ok(names.includes(`name="${name}"`), name);
// Het logo staat op het eerste blad en is het echte logobestand.
const dataParts = unzipSync(new Uint8Array(await readFile(dataFile)));
assert.deepEqual(Buffer.from(dataParts["xl/media/image1.png"]), await readFile(new URL("../public/roostr-logo-liggend.png", import.meta.url)));
assert.ok(strFromU8(dataParts["xl/worksheets/sheet1.xml"]).includes('<drawing r:id="rId1"/>'));

// Hetzelfde bestand weer inlezen in dezelfde school verdubbelt niets.
const before = [await count("Lesopdrachten"), await count("Leerkrachten"), await count("Klassen"), await count("Lokalen")];
await page.getByRole("button", { name: "Hele school inlezen uit Excel" }).click();
await dialog.getByLabel("Excel-werkmap").setInputFiles(dataFile);
await plan.waitFor();
assert.equal(await plan.getByText("Niet herkend").count(), 0);
await dialog.getByRole("button", { name: /rijen inlezen$/ }).click();
await done.waitFor();
await done.getByText(`Lesopdrachten: 0 toegevoegd, ${before[0]} stonden er al`).waitFor();
assert.equal(await dialog.getByText(/vraagt aandacht|vragen aandacht/).count(), 0, "wat er al stond is geen probleem");
await dialog.getByRole("button", { name: "Sluiten" }).click();
assert.deepEqual([await count("Lesopdrachten"), await count("Leerkrachten"), await count("Klassen"), await count("Lokalen")], before);

await newSchool("Middenschool De Kopie");
await page.getByRole("button", { name: "Hele school inlezen uit Excel" }).click();
await dialog.getByLabel("Excel-werkmap").setInputFiles(dataFile);
await plan.waitFor();
assert.equal(await plan.getByText("Niet herkend").count(), 0);
await dialog.getByRole("button", { name: /rijen inlezen$/ }).click();
await done.waitFor();
assert.equal(await dialog.getByText(/vraagt aandacht|vragen aandacht/).count(), 0, "geen overgeslagen rijen of waarschuwingen");
await dialog.getByRole("button", { name: "Sluiten" }).click();
assert.deepEqual([await count("Lesopdrachten"), await count("Leerkrachten"), await count("Klassen"), await count("Lokalen")], [5, 3, 2, 5]);
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
await page.locator("tbody tr", { has: page.locator('input[value="Claes"]') }).getByRole("button", { name: "8 u niet" }).waitFor();
await save();

// 5. Een sjabloon en een voorbeeld downloaden.
await page.getByRole("button", { name: "Hele school inlezen uit Excel" }).click();
const blankDownload = page.waitForEvent("download");
await dialog.getByRole("button", { name: "Leeg sjabloon downloaden" }).click();
const blank = await blankDownload;
assert.equal(blank.suggestedFilename(), "roostr-sjabloon.xlsx");
const blankParts = unzipSync(new Uint8Array(await readFile(await blank.path())));
const blankBook = strFromU8(blankParts["xl/workbook.xml"]);
assert.ok(blankBook.indexOf('name="Uitleg"') < blankBook.indexOf('name="Lesopdrachten"'));
// Het logo van Roostr staat op het tabblad Uitleg, en elke kolom van de lesopdrachten heeft uitleg.
assert.ok(Object.keys(blankParts).some((name) => name.startsWith("xl/media/")));
assert.match(strFromU8(blankParts["xl/worksheets/sheet2.xml"]), /promptTitle="Klas"/);
const busoDownload = page.waitForEvent("download");
await dialog.getByRole("button", { name: "Voorbeeld buitengewoon secundair" }).click();
assert.equal((await busoDownload).suggestedFilename(), "roostr-voorbeeld-buso.xlsx");
const exampleDownload = page.waitForEvent("download");
await dialog.getByRole("button", { name: "Voorbeeld secundair" }).click();
const example = await exampleDownload;
assert.equal(example.suggestedFilename(), "roostr-voorbeeld.xlsx");
await dialog.getByLabel("Excel-werkmap").setInputFiles(await example.path());
await plan.waitFor();
// Lokalen, leerkrachten, klassen, lesopdrachten, beschikbaarheid en vrije dagen.
assert.equal(await plan.locator("tbody tr").count(), 6);
await dialog.getByRole("button", { name: "Annuleren" }).click();

// 6. Een rooster maken met de ingelezen gegevens en het downloaden als werkmap.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 90_000 });
const rosterDownload = page.waitForEvent("download");
await page.getByText("Exporteren", { exact: true }).click();
await page.getByRole("button", { name: "Excel-werkmap (.xlsx)" }).click();
const roster = await rosterDownload;
assert.equal(roster.suggestedFilename(), "middenschool-de-kopie-rooster.xlsx");
const rosterParts = unzipSync(new Uint8Array(await readFile(await roster.path())));
const perTeacher = strFromU8(rosterParts["xl/worksheets/sheet3.xml"]);
assert.ok(perTeacher.includes("Claes") && perTeacher.includes("Natuurwetenschappen"));
// Elk blad begint met het logo en de naam van de school.
assert.ok(rosterParts["xl/media/image1.png"], "logo in de werkmap");
for (const n of [1, 2, 3, 4]) {
  const xml = strFromU8(rosterParts[`xl/worksheets/sheet${n}.xml`]);
  assert.ok(xml.includes('<drawing r:id="rId1"/>') && xml.includes("Rooster Middenschool De Kopie"), `hoofding op blad ${n}`);
}
if (shots) await roster.saveAs(`${shots}/rooster.xlsx`);
await shot("excel-5-rooster");

// 7. Het rooster in het formaat van Untis, om in Smartschool of Informat in te lezen: elke les van het rooster staat erin.
const untisDownload = page.waitForEvent("download");
await page.getByText("Exporteren", { exact: true }).click();
await page.getByRole("button", { name: "Untis-bestanden (.zip)" }).click();
const untis = await untisDownload;
assert.equal(untis.suggestedFilename(), "middenschool-de-kopie-rooster-untis.zip");
const untisParts = unzipSync(new Uint8Array(await readFile(await untis.path())));
assert.deepEqual(Object.keys(untisParts).sort(), ["GPU001.TXT", "GPU002.TXT", "GPU003.TXT", "GPU004.TXT", "GPU005.TXT", "GPU006.TXT", "LEESMIJ.txt"]);
const gpu001 = strFromU8(untisParts["GPU001.TXT"]).trim().split("\r\n");
assert.ok(gpu001.length > 10, `het rooster heeft regels (${gpu001.length})`);
assert.match(gpu001[0], /^\d+,"[^"]+",("[^"]*")?,"[^"]+",("[^"]*")?,[1-7],\d+$/);
assert.ok(strFromU8(untisParts["GPU004.TXT"]).includes('"CLA'), "Claes krijgt de afkorting CLA");

await browser.close();
console.log("Alle controles geslaagd (ook de Untis-bestanden).");
