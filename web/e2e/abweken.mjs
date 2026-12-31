// End-to-end controle van A- en B-weken: lesopdrachten met een week plakken, een rooster
// laten maken waarin de A-les en de B-les een lesuur delen, per week bekijken, exporteren
// en een week die te vol zit.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/abweken.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { strFromU8, unzipSync } from "fflate";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
page.on("dialog", (d) => d.accept());
const save = async () => {
  await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
  await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
};

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Wies Weken");
await page.getByLabel("E-mailadres").fill(`wies-weken-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Atheneum Om De Week");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
// Zonder vakanties: anders valt de eerste les van een A- of B-week in de kerstvakantie weg en klopt de vergelijking
// van de startdatums niet meer.
await page.getByLabel("Vlaamse schoolvakanties").selectOption("0");
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
await page.getByRole("button", { name: "Gegevens", exact: true }).click();

// Zonder A- of B-lessen staat er alleen een tip, en bij de dagindeling geen datum.
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
// Eén klas met een week die helemaal vol zit: 35 lesuren elke week, plus één lesuur dat
// in week A aardrijkskunde is en in week B geschiedenis. Dat past alleen als die twee
// lessen hetzelfde lesuur delen.
const weekly = [
  ["Wiskunde", "Peeters", 6],
  ["Nederlands", "Janssens", 6],
  ["Frans", "Dubois", 5],
  ["Engels", "Maes", 4],
  ["Techniek", "Goossens", 4],
  ["Natuurwetenschappen", "Claes", 3],
  ["Godsdienst", "De Smet", 3],
  ["Muziek", "Wouters", 2],
  ["Beeld", "Lambrechts", 2],
];
const pasted = [
  "Vak\tLeerkracht\tKlas\tUren\tWeek",
  ...weekly.map(([vak, wie, uren]) => `${vak}\t${wie}\t1A\t${uren}\t`),
  "Aardrijkskunde\tWillems\t1A\t1\tA",
  "Geschiedenis\tMertens\t1A\t1\tweek B",
].join("\n");
await page.getByLabel("Geplakte gegevens").fill(pasted);
await page.getByRole("button", { name: "11 rijen importeren" }).click();
await page.getByText("11 lesopdrachten toegevoegd, 11 nieuwe leerkrachten, 1 nieuwe klas").waitFor();
await page.getByRole("button", { name: "Sluiten" }).click();
const weekOf = (subject) => page.locator("tbody tr", { has: page.locator(`input[value="${subject}"]`) }).getByLabel("Week", { exact: true });
assert.equal(await weekOf("Aardrijkskunde").inputValue(), "A");
assert.equal(await weekOf("Geschiedenis").inputValue(), "B");
assert.equal(await weekOf("Wiskunde").inputValue(), "");
assert.match(await page.locator("[data-week-hint]").innerText(), /Een les in week A of week B staat maar om de twee weken/);
await shot("ab-1-lesopdrachten");

await page.getByRole("button", { name: /^Lokalen/ }).click();
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
await page.getByLabel("Geplakte gegevens").fill("A101;klas;28");
await page.getByRole("button", { name: "1 rij importeren" }).click();
await page.getByText("1 lokaal toegevoegd").waitFor();
await page.getByRole("button", { name: "Sluiten" }).click();

// De klas heeft 37 uren aan lesopdrachten, maar in elke week 36: precies een volle week.
await page.getByRole("button", { name: /^Klassen/ }).click();
await page.getByText("De week telt 36 lesuren.").waitFor();
await page.getByText("36 / 36", { exact: true }).waitFor();

// Dagindeling: welke kalenderweek is een A-week?
await page.getByRole("button", { name: "Dagindeling" }).click();
const weekStart = page.locator("[data-week-start]");
await weekStart.getByText(/Deze week is week [AB]\./).waitFor();
const monday = new Date();
monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
await weekStart.getByLabel("Een dag in een A-week").fill(iso(monday));
await weekStart.getByText("Deze week is week A.").waitFor();
await shot("ab-2-dagindeling");
await save();

// Rooster maken: de A-les en de B-les staan samen op één lesuur, elk met hun week erbij.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 90_000 });
const cellOf = (subject) => page.locator("[role=gridcell]", { has: page.locator("[data-lesson]", { hasText: subject }) });
assert.equal(await cellOf("Aardrijkskunde").count(), 1);
const sharedSlot = await cellOf("Aardrijkskunde").getAttribute("data-slot");
assert.equal(await cellOf("Geschiedenis").getAttribute("data-slot"), sharedSlot, "de A-les en de B-les delen een lesuur");
assert.deepEqual(await cellOf("Aardrijkskunde").locator("[data-week]").evaluateAll((els) => els.map((e) => e.dataset.week)), ["A", "B"]);
assert.equal(await page.locator("[data-lesson]").count(), 37);
assert.equal(await page.locator("[data-conflicts]").count(), 0);
await shot("ab-3-beide-weken");

// Per week bekijken: in week A alleen aardrijkskunde, in week B alleen geschiedenis.
const filter = page.locator("[data-week-filter]");
// Bij de dagindeling is deze week als A-week gekozen: dat staat bij de knop.
await filter.getByRole("button", { name: "Week A (nu)" }).waitFor();
await filter.getByRole("button", { name: /^Week A/ }).click();
assert.equal(await page.locator("[data-lesson]").count(), 36);
assert.equal(await page.locator("[data-lesson]", { hasText: "Geschiedenis" }).count(), 0);
assert.equal(await page.locator("[data-lesson]", { hasText: "Aardrijkskunde" }).count(), 1);
await shot("ab-4-week-a");
await filter.getByRole("button", { name: "Week B", exact: true }).click();
assert.equal(await page.locator("[data-lesson]", { hasText: "Geschiedenis" }).count(), 1);
assert.equal(await page.locator("[data-lesson]", { hasText: "Aardrijkskunde" }).count(), 0);
await filter.getByRole("button", { name: "Beide weken" }).click();

// Het lokaal is in beide weken op dat lesuur bezet, door een andere les.
await page.getByRole("tab", { name: "Lokalen" }).click();
assert.equal(await cellOf("Aardrijkskunde").getAttribute("data-slot"), sharedSlot);
assert.equal(await cellOf("Aardrijkskunde").locator("[data-lesson]").count(), 2);
await page.getByRole("tab", { name: "Klassen" }).click();

// Kwaliteit: geen springuren, en de uitleg over de twee weken staat erbij.
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
await page.getByText(/Deze school heeft A- en B-weken/).waitFor();
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();

// Exporteren: de week staat in de CSV, in de werkmap en in de agenda.
const csvDownload = page.waitForEvent("download");
await page.getByText("Exporteren", { exact: true }).click();
await page.getByRole("button", { name: "CSV-bestand" }).click();
const csv = await readFile(await (await csvDownload).path(), "utf8");
assert.ok(csv.startsWith("\uFEFFDag;Lesuur;Tijd;Vak;Klas;Leerkracht;Lokaal;Week"));
assert.match(csv, /;Aardrijkskunde;1A;Willems;A101;A\r\n/);
assert.match(csv, /;Geschiedenis;1A;Mertens;A101;B\r\n/);
const xlsxDownload = page.waitForEvent("download");
await page.getByText("Exporteren", { exact: true }).click();
await page.getByRole("button", { name: "Excel-werkmap (.xlsx)" }).click();
const xlsx = await xlsxDownload;
const perClass = strFromU8(unzipSync(new Uint8Array(await readFile(await xlsx.path())))["xl/worksheets/sheet2.xml"]);
assert.match(perClass, /Week A\nAardrijkskunde\nWillems\nA101\n\nWeek B\nGeschiedenis\nMertens\nA101/);
if (shots) await xlsx.saveAs(`${shots}/ab-rooster.xlsx`);

const calendarDownload = page.waitForEvent("download");
await page.getByRole("button", { name: "Naar agenda" }).click();
const ics = (await readFile(await (await calendarDownload).path(), "utf8")).replace(/\r\n /g, "");
const eventOf = (subject) => ics.split("BEGIN:VEVENT").find((e) => e.includes(`SUMMARY:${subject}`));
// (Vlak voor het einde van het schooljaar blijft er maar één les over, zonder herhaling.)
for (const subject of ["Aardrijkskunde", "Geschiedenis"]) {
  if (eventOf(subject).includes("RRULE")) assert.match(eventOf(subject), /RRULE:FREQ=WEEKLY;INTERVAL=2;/);
}
assert.doesNotMatch(eventOf("Wiskunde"), /INTERVAL/);
// Deze week is een A-week: aardrijkskunde begint deze week, geschiedenis een week later.
const startOf = (subject) => /DTSTART;TZID=Europe\/Brussels:(\d{8})/.exec(eventOf(subject))[1];
const day = (text) => Date.UTC(Number(text.slice(0, 4)), Number(text.slice(4, 6)) - 1, Number(text.slice(6, 8)));
assert.equal(day(startOf("Geschiedenis")) - day(startOf("Aardrijkskunde")), 7 * 24 * 60 * 60 * 1000);

// Afdrukken: beide weken op één blad, met A en B bij de les.
await page.evaluate(() => (window.print = () => {}));
await page.getByText("Afdrukken", { exact: true }).click();
await page.getByRole("button", { name: "Alleen 1A" }).click();
await page.locator("[data-print-sheets] .print-page").first().waitFor({ state: "attached" });
assert.equal(await page.locator("[data-print-sheets] [data-week]").count(), 2);
await page.emulateMedia({ media: "print" });
const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, path: shots ? `${shots}/ab-afdruk.pdf` : undefined });
assert.equal((pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length, 1);
await page.emulateMedia({ media: "screen" });

// Verzamelrooster: alle leerkrachten onder elkaar op één blad; A- en B-les op hetzelfde uur met een schuine streep.
await page.getByText("Afdrukken", { exact: true }).click();
await page.getByRole("button", { name: "Verzamelrooster leerkrachten" }).click();
const overview = page.locator('[data-print-sheets][data-overview="leerkracht"]');
await overview.waitFor({ state: "attached" });
const teacherCount = await overview.locator("[data-overview-row]").count();
assert.ok(teacherCount >= 2, `verzamelrooster met ${teacherCount} leerkrachten`);
const cells = await overview.locator("td").allTextContents();
assert.ok(cells.some((t) => t.includes("1A")), "het verzamelrooster toont de klassen");
await page.emulateMedia({ media: "print" });
const overviewPdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, path: shots ? `${shots}/verzamelrooster.pdf` : undefined });
assert.equal((overviewPdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length, 1);
await page.emulateMedia({ media: "screen" });

// Bewaren en herladen: het rooster met weken blijft kloppen.
await page.getByRole("button", { name: "Bewaren", exact: true }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ state: "detached" });
await page.reload();
await filter.waitFor();
assert.equal(await page.locator("[data-lesson]").count(), 37);
assert.equal(await page.locator("[data-conflicts]").count(), 0);

// Zet geschiedenis ook in week A: die week is dan te vol, en het bestaande rooster past niet meer.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await weekOf("Geschiedenis").selectOption("A");
await save();
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
const stale = page.locator("[data-conflicts]");
await stale.waitFor();
assert.match(await stale.innerText(), /Klas 1A heeft op .* al les: (Aardrijkskunde \(1A\) en Geschiedenis \(1A\)|Geschiedenis \(1A\) en Aardrijkskunde \(1A\))\. Dat is in week A\./);
await shot("ab-5-past-niet-meer");
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
await page.getByText("Klas 1A heeft in week A 37 lesuren, maar de week telt maar 36 open slots.").waitFor({ timeout: 60_000 });
await shot("ab-6-week-te-vol");

await browser.close();
console.log("Alle controles geslaagd.");
