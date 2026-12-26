// End-to-end controle van vakanties en vrije dagen: de Vlaamse schoolvakanties invullen,
// eigen vrije dagen toevoegen en plakken, de A/B-telling rond vakanties, de melding bij
// het rooster en een agenda die de vrije dagen overslaat.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/vakanties.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import { openData } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
page.on("dialog", (d) => d.accept());
const save = async () => {
  await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
  await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
};

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const belgian = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const compact = (d) => iso(d).replaceAll("-", "");
const today = new Date();
// Het schooljaar dat nu loopt (vanaf augustus het nieuwe).
const year = today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1;
// Een woensdag over minstens een week: de facultatieve verlofdag van deze school.
const dayOff = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
while (dayOff.getDay() !== 3) dayOff.setDate(dayOff.getDate() + 1);
// Een donderdag half juni, nooit een feestdag: die namiddag is er oudercontact en dus geen les.
const halfDay = new Date(year + 1, 5, 8);
// Een periode van vijf weken waarin de school elke vrijdag vrij is (bv. een project op vrijdag).
const fridaysFrom = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 14);
const fridaysUntil = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 49);
while (halfDay.getDay() !== 4) halfDay.setDate(halfDay.getDate() + 1);

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Vera Vakantie");
await page.getByLabel("E-mailadres").fill(`vera-vakantie-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Atheneum Met Verlof");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
// Zonder vakanties: deze test vult ze zelf in of rekent met de dagen die eraan komen.
await page.getByLabel("Vlaamse schoolvakanties").selectOption("0");
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
await page.getByRole("button", { name: "Gegevens", exact: true }).click();

// Eén klas met een volle week (elke dag les), en één lesuur dat om de twee weken wisselt.
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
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
await page.getByLabel("Geplakte gegevens").fill(
  ["Vak\tLeerkracht\tKlas\tUren\tWeek", ...weekly.map(([vak, wie, uren]) => `${vak}\t${wie}\t1A\t${uren}\t`), "Aardrijkskunde\tWillems\t1A\t1\tA", "Geschiedenis\tMertens\t1A\t1\tB"].join("\n"),
);
await page.getByRole("button", { name: "11 rijen importeren" }).click();
await page.getByText("11 lesopdrachten toegevoegd").waitFor();
await page.getByRole("button", { name: "Sluiten" }).click();
await page.getByRole("button", { name: /^Lokalen/ }).click();
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
await page.getByLabel("Geplakte gegevens").fill("A101;klas;28");
await page.getByRole("button", { name: "1 rij importeren" }).click();
await page.getByText("1 lokaal toegevoegd").waitFor();
await page.getByRole("button", { name: "Sluiten" }).click();

// 1. De Vlaamse schoolvakanties in één keer invullen; nog eens klikken verdubbelt niets.
await page.getByRole("button", { name: "Dagindeling" }).click();
const holidays = page.locator("[data-holidays]");
const rows = holidays.locator("[data-holiday]");
assert.equal(await rows.count(), 0);
await holidays.getByRole("button", { name: `Schoolvakanties ${year}-${year + 1} invullen` }).click();
const filled = await rows.count();
assert.ok(filled === 9 || filled === 10, `${filled} vrije periodes na het invullen`);
const rowOf = (name) => holidays.locator("[data-holiday]", { has: page.locator(`input[value="${name}"]`) });
const period = async (name) => [await rowOf(name).locator("input[type=date]").nth(0).inputValue(), await rowOf(name).locator("input[type=date]").nth(1).inputValue()];
assert.deepEqual(await period("Zomervakantie"), [`${year + 1}-07-01`, `${year + 1}-08-31`]);
assert.deepEqual(await period("Wapenstilstand"), [`${year}-11-11`, `${year}-11-11`]);
if (year === 2026) {
  assert.deepEqual(await period("Herfstvakantie"), ["2026-11-02", "2026-11-08"]);
  assert.deepEqual(await period("Kerstvakantie"), ["2026-12-21", "2027-01-03"]);
  assert.deepEqual(await period("Krokusvakantie"), ["2027-02-08", "2027-02-14"]);
  assert.deepEqual(await period("Paasvakantie"), ["2027-03-29", "2027-04-11"]);
}
await holidays.getByRole("button", { name: `Schoolvakanties ${year}-${year + 1} invullen` }).click();
assert.equal(await rows.count(), filled);

// 2. Een eigen vrije dag toevoegen (vandaag) en een naam geven.
await holidays.getByRole("button", { name: "Vrije dag toevoegen" }).click();
assert.equal(await rows.count(), filled + 1);
const added = rows.last();
assert.equal(await added.locator("input[type=date]").nth(0).inputValue(), iso(today));
await added.getByLabel(/^Naam van vrije periode/).fill("Pedagogische studiedag");
// Een einde vóór het begin kan niet: het begin schuift mee.
const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
await rowOf("Pedagogische studiedag").getByLabel("Laatste dag van Pedagogische studiedag").fill(iso(yesterday));
assert.deepEqual(await period("Pedagogische studiedag"), [iso(yesterday), iso(yesterday)]);
await rowOf("Pedagogische studiedag").getByLabel("Laatste dag van Pedagogische studiedag").fill(iso(today));
await rowOf("Pedagogische studiedag").getByLabel("Eerste dag van Pedagogische studiedag").fill(iso(today));
assert.deepEqual(await period("Pedagogische studiedag"), [iso(today), iso(today)]);

// 3. Vrije dagen plakken uit Excel: een hele dag, een vrije namiddag, elke vrijdag een tijdlang, één die er al staat, één zonder datum.
await holidays.getByRole("button", { name: "Plakken uit Excel" }).click();
await page.getByLabel("Geplakte gegevens").fill(
  [
    "Naam\tVan\tTot en met\tDagdeel\tElke week op",
    `Facultatieve verlofdag\t${belgian(dayOff)}\t\t\t`,
    `Oudercontact\t${belgian(halfDay)}\t\tnamiddag\t`,
    `Projectvrijdag\t${belgian(fridaysFrom)}\t${belgian(fridaysUntil)}\t\tvrijdag`,
    `Zomer\t01/07/${year + 1}\t31/08/${year + 1}\t\t`,
    "Sportdag\tin mei\t\t\t",
  ].join("\n"),
);
await page.getByRole("button", { name: "5 rijen importeren" }).click();
await page.getByText("3 vakanties en vrije dagen toegevoegd").waitFor();
await page.getByText(/is geen datum/).waitFor();
await shot("vakanties-1-plakken");
await page.getByRole("button", { name: "Sluiten" }).click();
assert.equal(await rows.count(), filled + 4);
assert.deepEqual(await period("Facultatieve verlofdag"), [iso(dayOff), iso(dayOff)]);
await holidays.locator("[data-holiday-summary]").getByText(`${filled + 4} vrije periodes`).waitFor();
// Het dagdeel staat erbij en is met de hand te kiezen; een hele dag blijft een hele dag.
const part = (name) => rowOf(name).getByLabel(`Dagdeel van ${name}`);
assert.equal(await part("Oudercontact").inputValue(), "namiddag");
assert.equal(await part("Facultatieve verlofdag").inputValue(), "");
await part("Oudercontact").selectOption({ label: "alleen de voormiddag" });
assert.equal(await part("Oudercontact").inputValue(), "voormiddag");
await part("Oudercontact").selectOption({ label: "alleen de namiddag" });
// De vaste weekdag staat erbij en is te wijzigen; bij één enkele dag is er geen keuze.
const weekday = (name) => rowOf(name).getByLabel(`Weekdag van ${name}`);
assert.equal(await weekday("Projectvrijdag").inputValue(), "4");
await weekday("Projectvrijdag").selectOption({ label: "elke donderdag" });
assert.equal(await weekday("Projectvrijdag").inputValue(), "3");
await weekday("Projectvrijdag").selectOption({ label: "elke vrijdag" });
assert.equal(await weekday("Facultatieve verlofdag").count(), 0);

// 4. Week A en B: tellen vakantieweken mee? De uitleg verandert mee met de keuze.
const weekStart = page.locator("[data-week-start]");
await weekStart.getByText("De weken wisselen elke kalenderweek af, ook tijdens een vakantie.").waitFor();
await weekStart.getByLabel("Vakantieweken tellen niet mee").check();
await weekStart.getByText(/een week zonder lesdag .* telt niet mee/).waitFor();
await shot("vakanties-2-dagindeling");
await save();

// 5. Na herladen staat alles er nog.
await page.reload();
await openData(page);
await page.getByRole("button", { name: "Dagindeling" }).click();
assert.equal(await rows.count(), filled + 4);
assert.deepEqual(await period("Facultatieve verlofdag"), [iso(dayOff), iso(dayOff)]);
assert.equal(await part("Oudercontact").inputValue(), "namiddag");
assert.equal(await weekday("Projectvrijdag").inputValue(), "4");
assert.ok(await weekStart.getByLabel("Vakantieweken tellen niet mee").isChecked());

// 6. Bij het rooster staat dat er vandaag geen les is.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 90_000 });
const note = await page.locator("[data-holiday-note]").innerText();
assert.match(note, /^(Vandaag is er geen les: Pedagogische studiedag\.|Nu geen les: .+, tot en met .+\.)$/);
await shot("vakanties-3-rooster");

// 7. De agenda slaat elke vrije dag over. We rekenen alle afspraken uit en kijken na dat er
//    geen enkele op vandaag, op de facultatieve verlofdag of in de zomervakantie valt.
const download = page.waitForEvent("download");
await page.getByRole("button", { name: "Naar agenda" }).click();
const ics = (await readFile(await (await download).path(), "utf8")).replace(/\r\n /g, "");
const toDate = (text) => Date.UTC(Number(text.slice(0, 4)), Number(text.slice(4, 6)) - 1, Number(text.slice(6, 8)));
const occurrences = new Map(); // jjjjmmdd -> aantal afspraken
const hours = new Map(); // jjjjmmdd -> de beginuren van de afspraken op die dag
const events = ics.split("BEGIN:VEVENT").slice(1);
assert.ok(events.length >= 20, `${events.length} afspraken`); // opeenvolgende uren van één vak zijn samen één afspraak
for (const event of events) {
  const [, start, hour] = /DTSTART;TZID=Europe\/Brussels:(\d{8})T(\d{4})/.exec(event);
  const rule = /RRULE:FREQ=WEEKLY;(INTERVAL=2;)?UNTIL=(\d{8})/.exec(event);
  const skipped = new Set([...event.matchAll(/EXDATE;TZID=Europe\/Brussels:(\d{8})/g)].map((m) => m[1]));
  const step = (rule?.[1] ? 14 : 7) * 24 * 60 * 60 * 1000;
  const until = rule ? toDate(rule[2]) : toDate(start);
  for (let t = toDate(start); t <= until; t += step) {
    const day = new Date(t).toISOString().slice(0, 10).replaceAll("-", "");
    if (skipped.has(day)) continue;
    occurrences.set(day, (occurrences.get(day) ?? 0) + 1);
    hours.set(day, [...(hours.get(day) ?? []), hour]);
  }
}
assert.ok(occurrences.size > 0);
assert.ok(!occurrences.has(compact(today)), "vandaag is een vrije dag, maar er staat een les in de agenda");
assert.ok(!occurrences.has(compact(dayOff)), "op de facultatieve verlofdag staat een les in de agenda");
for (const day of occurrences.keys()) {
  assert.ok(day < `${year + 1}0701` || day > `${year + 1}0831`, `les op ${day}, in de zomervakantie`);
  assert.notEqual(day, `${year}1111`, "les op 11 november");
}
// Op de dag van het oudercontact is er alleen in de voormiddag les; een week eerder de hele dag.
if (halfDay > today) {
  const weekBefore = new Date(halfDay.getFullYear(), halfDay.getMonth(), halfDay.getDate() - 7);
  const at = (day) => (hours.get(compact(day)) ?? []).sort();
  assert.ok(at(weekBefore).some((h) => h < "1200") && at(weekBefore).some((h) => h > "1200"), `gewone donderdag: ${at(weekBefore)}`);
  assert.ok(at(halfDay).length > 0, "op de voormiddag van het oudercontact is er les");
  assert.ok(at(halfDay).every((h) => h < "1200"), `les in de namiddag van het oudercontact: ${at(halfDay)}`);
}
// In de periode van de projectvrijdag is er op vrijdag nooit les, op donderdag wel.
const inFridays = [...occurrences.keys()].filter((day) => day >= compact(fridaysFrom) && day <= compact(fridaysUntil));
const weekdayOf = (day) => new Date(toDate(day)).getUTCDay();
assert.ok(!inFridays.some((day) => weekdayOf(day) === 5), `les op een projectvrijdag: ${inFridays.filter((day) => weekdayOf(day) === 5)}`);
assert.ok(inFridays.some((day) => weekdayOf(day) === 4), "in de periode van de projectvrijdag is er op donderdag les");
assert.ok([...occurrences.keys()].some((day) => day > compact(fridaysUntil) && weekdayOf(day) === 5), "na de periode is er op vrijdag weer les");
// Er zijn wel degelijk woensdagen met les, en nergens meer dan één volle lesdag.
assert.ok([...occurrences.keys()].some((day) => new Date(toDate(day)).getUTCDay() === 3));
if (year === 2026 && iso(today) < "2026-12-21") {
  for (const day of ["20261221", "20261230", "20270210", "20270329", "20270506", "20270507", "20270517"]) {
    assert.ok(!occurrences.has(day), `les op ${day}, een vrije dag`);
  }
  assert.ok(occurrences.has("20270104"), "op 4 januari 2027 is er weer les");
}

await browser.close();
console.log("Alle controles geslaagd.");
