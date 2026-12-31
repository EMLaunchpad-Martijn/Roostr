// End-to-end controle van beginnen vanaf nul: een school zonder gegevens vult in de lessentabel
// haar klassen, vakken en leerkrachten in, neemt de vakken van een klas over voor een andere,
// geeft elke klas een lokaal en laat een rooster maken. Een vak zonder leerkracht krijgt wel een
// plaats in het rooster.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/vanafnul.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { downloadWorkbook, openData } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
page.on("dialog", (d) => d.accept());
const table = page.locator("[data-lesson-table]");
const status = page.locator("[data-table-status]");
const add = async (label, text, said) => {
  await page.getByLabel(label).fill(text);
  await page.getByLabel(label).press("Enter");
  await status.getByText(said).waitFor();
};
const hours = (subject, name) => page.getByLabel(`Lesuren ${subject} voor ${name}`);
const teacher = (subject, name) => page.getByLabel(`Leerkracht ${subject} voor ${name}`);
const classHours = (name) => page.locator(`[data-class="${name}"] [data-class-hours]`).innerText();
const count = async (section) => (await page.getByRole("button", { name: new RegExp(`^${section}`) }).innerText()).replace(/\D/g, "");

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Nora Nul");
await page.getByLabel("E-mailadres").fill(`nora-nul-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
// Eerst rondkijken met de demoschool, en daarna alles wissen om met de eigen school te beginnen.
await page.getByLabel("Naam van de school").fill("Proefschool");
assert.equal(await page.getByLabel(/Begin met de gegevens van de demoschool/).isChecked(), false, "een nieuwe school begint leeg");
await page.getByLabel(/Begin met de gegevens van de demoschool/).check();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
await openData(page);
assert.equal(await page.getByRole("button", { name: "Lijst", exact: true }).getAttribute("aria-pressed"), "true", "met gegevens begint Roostr in de lijst");
await page.getByRole("button", { name: "Alle gegevens wissen" }).click();
await table.waitFor();
assert.deepEqual([await count("Lesopdrachten"), await count("Leerkrachten"), await count("Klassen"), await count("Lokalen")], ["0", "0", "0", "0"]);
await page.getByRole("button", { name: "Dagindeling" }).click();
await page.getByRole("button", { name: "Woensdag, lesuur 5: geen les" }).waitFor();
// Ongedaan maken brengt de demoschool terug zolang er niet bewaard is.
await page.getByRole("button", { name: "Ongedaan maken", exact: true }).click();
await page.getByRole("button", { name: /^Lesopdrachten\s*60$/ }).waitFor();
assert.equal(await page.getByRole("button", { name: "Alle gegevens wissen" }).count(), 1);

await page.goto(`${base}/scholen`);
await page.getByLabel("Naam van de school").fill("Middenschool Het Begin");
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
assert.equal(await page.getByRole("button", { name: "Alle gegevens wissen" }).count(), 0, "een lege school heeft niets te wissen");

// 1. Een lege school begint in de lessentabel, met uitleg in drie stappen.
await page.getByRole("button", { name: "Naar Gegevens" }).click();
await table.waitFor();
assert.match(await page.locator("[data-table-start]").innerText(), /Typ hierboven je klassen/);
// Een lijst vakken om mee te beginnen, ook voor het buitengewoon secundair.
assert.deepEqual(await page.locator("[data-preset]").allInnerTexts(), ["Secundair, 1ste graad", "Buitengewoon secundair, OV3", "Buitengewoon secundair, OV1 en OV2"]);
await shot("vanafnul-1-leeg");

// 2. Klassen, vakken en leerkrachten: meerdere namen tegelijk, en wat er al staat komt er niet nog eens bij.
await add("Klassen toevoegen", "1A, 1B; 2A", "3 klassen toegevoegd.");
await add("Klassen toevoegen", "1a, 2B", "1 klas toegevoegd, 1 stond er al.");
await add("Vakken toevoegen", "Nederlands, Wiskunde, Frans, LO", "4 vakken toegevoegd.");
await add("Leerkrachten toevoegen", "Mevr. Peeters, Dhr. Janssens, Mevr. Jacobs", "3 leerkrachten toegevoegd.");
assert.deepEqual([await count("Klassen"), await count("Leerkrachten"), await count("Lesopdrachten")], ["4", "3", "0"]);
assert.equal(await page.locator("[data-table-start]").count(), 0, "de tabel staat er");

// 3. Uren typen maakt de lesopdracht, de leerkracht kies je erbij of later.
await hours("Nederlands", "1A").fill("5");
await teacher("Nederlands", "1A").selectOption({ label: "Dhr. Janssens" });
await hours("Wiskunde", "1A").fill("4");
await hours("Frans", "1A").fill("3");
await teacher("Frans", "1A").selectOption({ label: "Mevr. Jacobs" });
// Eerst de leerkracht kiezen kan ook: de les komt er dan met één lesuur.
await teacher("LO", "1A").selectOption({ label: "Mevr. Peeters" });
assert.equal(await hours("LO", "1A").inputValue(), "1");
await hours("LO", "1A").fill("2");
assert.equal(await count("Lesopdrachten"), "4");
assert.equal(await classHours("1A"), "14 van 36 u");
assert.equal(await table.locator("[data-unassigned]").getAttribute("data-unassigned"), "1", "Wiskunde heeft nog geen leerkracht");
assert.match(await table.locator("[data-teacher-hours]").innerText(), /Dhr\. Janssens\s*5/);

// Het urenvak leegmaken en opnieuw typen houdt de leerkracht; pas bij het verlaten verdwijnt een lege les.
await hours("Nederlands", "1A").fill("");
await hours("Nederlands", "1A").fill("6");
assert.equal(await teacher("Nederlands", "1A").inputValue() !== "", true, "de leerkracht blijft staan");
await hours("Nederlands", "1A").fill("5");

// Een klas van hetzelfde jaar zonder die vakken: 1A kan ze in één klik doorgeven.
const spread = page.getByRole("button", { name: "Lesuren van 1A kopiëren naar de andere klassen van het 1ste jaar" });
assert.equal((await spread.textContent()).trim(), "Ook voor 1B");
assert.equal(await page.locator("[data-class='2A'] [data-spread]").count(), 0, "2A heeft geen lesuren om door te geven");

// 4. De vakken van 1A overnemen: voor 1B met leerkrachten, voor 2A alleen de lesuren.
await page.getByLabel("Vakken voor 1B overnemen van een andere klas").selectOption({ label: "1A met leerkrachten" });
await status.getByText("4 vakken van 1A overgenomen voor 1B.").waitFor();
assert.equal(await teacher("Frans", "1B").evaluate((el) => el.selectedOptions[0].text), "Mevr. Jacobs");
await spread.waitFor({ state: "detached" });
await page.getByLabel("Vakken voor 2A overnemen van een andere klas").selectOption({ value: await optionValue("2A", "uren") });
await status.getByText("4 vakken van 1A overgenomen voor 2A.").waitFor();
assert.equal(await hours("Nederlands", "2A").inputValue(), "5");
assert.equal(await teacher("Nederlands", "2A").inputValue(), "", "zonder leerkrachten overgenomen");
// Wie het vak al geeft, staat bovenaan in de keuzelijst.
assert.equal(await teacher("Nederlands", "2A").locator("optgroup").first().getAttribute("label"), "Geeft dit vak al");
// Een klastitularis krijgt in één keer alle open vakken; daarna pas je de uitzonderingen aan.
const titular = page.getByLabel("Alle vakken zonder leerkracht van 2A geven aan");
assert.equal(await titular.getAttribute("data-assign-open"), "4");
await titular.selectOption({ label: "Mevr. Peeters" });
await status.getByText("Mevr. Peeters geeft nu 4 vakken meer in 2A.").waitFor();
assert.equal(await teacher("LO", "2A").evaluate((el) => el.selectedOptions[0].text.trim()), "Mevr. Peeters");
await teacher("Nederlands", "2A").selectOption({ label: "Dhr. Janssens" });
await teacher("Frans", "2A").selectOption({ label: "Mevr. Jacobs" });
// 2B krijgt geen les: de klas mag gewoon leeg blijven. Nul uren haalt een vak weer weg.
await hours("LO", "2A").fill("0");
await hours("LO", "2A").blur();
assert.equal(await count("Lesopdrachten"), "11");
// Een vak hernoemen past alle klassen aan.
await page.getByLabel("Naam van het vak LO").fill("Lichamelijke opvoeding");
await page.getByLabel("Naam van het vak LO").press("Enter");
await hours("Lichamelijke opvoeding", "1B").waitFor();
await shot("vanafnul-2-lessentabel");

// In de lijst staan dezelfde lesopdrachten, met alle instellingen.
await page.getByRole("button", { name: "Lijst", exact: true }).click();
assert.equal(await page.locator("tbody tr").count(), 11);
await page.getByRole("button", { name: "Lessentabel", exact: true }).click();
await table.waitFor();

// 5. Lokalen: elke klas in één keer een eigen klaslokaal, en een sporthal erbij.
await page.getByRole("button", { name: /^Lokalen/ }).click();
await page.getByRole("button", { name: "Geef elke klas een eigen klaslokaal" }).click();
await page.locator("[data-room-status]").getByText("4 klaslokalen gemaakt en als vast lokaal van de klas ingesteld.").waitFor();
assert.equal(await page.getByRole("button", { name: "Geef elke klas een eigen klaslokaal" }).count(), 0, "elke klas heeft nu een lokaal");
await page.locator("[data-room-start] select").selectOption({ label: "Sport" });
await page.getByLabel("Lokalen toevoegen").fill("Sporthal");
await page.getByLabel("Lokalen toevoegen").press("Enter");
await page.locator("[data-room-status]").getByText("1 lokaal toegevoegd.").waitFor();
assert.equal(await count("Lokalen"), "5");
await shot("vanafnul-3-lokalen");

// De opdracht van een leerkracht: de tabel toont wie nog uren te geven heeft en wie er te veel heeft.
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
const teacherRow = (name) => page.locator("tbody tr", { has: page.locator(`input[aria-label="Naam"][value="${name}"]`) });
await teacherRow("Dhr. Janssens").getByLabel("Opdracht in lesuren per week").fill("20");
await teacherRow("Mevr. Jacobs").getByLabel("Opdracht in lesuren per week").fill("8");
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
const load = (name) => table.locator("[data-teacher-hours] li", { hasText: name });
assert.match(await load("Janssens").innerText(), /Dhr\. Janssens\s+15 van 20/);
assert.deepEqual(
  [await load("Janssens").getAttribute("data-load"), await load("Jacobs").getAttribute("data-load"), await load("Peeters").getAttribute("data-load")],
  ["under", "over", null],
);
// Bij het kiezen van een leerkracht staat erbij hoeveel lesuren er nog bij kunnen.
assert.match(await teacher("Wiskunde", "1A").locator("option", { hasText: "Janssens" }).innerText(), /Dhr\. Janssens \(nog 5 u\)/);
assert.match(await teacher("Wiskunde", "1A").locator("option", { hasText: "Jacobs" }).innerText(), /1 u te veel/);
await shot("vanafnul-3b-opdracht");

// Een begeleider naast de leerkracht: zo staan er twee volwassenen in de klas.
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
await teacherRow("Mevr. Peeters").getByLabel("Functie").selectOption("begeleider");
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
await table.waitFor();
await page.getByLabel("Begeleider Frans voor 1A").selectOption({ label: "Mevr. Peeters" });
assert.notEqual(await page.getByLabel("Begeleider Frans voor 1A").inputValue(), "");
assert.equal(await teacher("Frans", "1A").evaluate((el) => el.selectedOptions[0].text.trim()), "Mevr. Jacobs", "de leerkracht blijft staan");
assert.ok(await page.getByLabel("Begeleider Wiskunde voor 1A").isDisabled(), "zonder leerkracht nog geen begeleider");
// 2A: alle vakken hebben een leerkracht, dus geen keuze voor een klastitularis.
assert.equal(await page.locator("[data-class='2A'] [data-assign-open]").count(), 0);

// 1A loopt maandag de eerste drie lesuren stage: dan geen les, en dat telt niet als springuur.
await page.getByRole("button", { name: /^Klassen/ }).click();
await page.getByRole("button", { name: "Wanneer 1A niet op school is" }).click();
for (const period of [1, 2, 3]) {
  await page.getByRole("dialog").getByRole("button", { name: new RegExp(`lesuur ${period}: vrij$`) }).first().click();
}
assert.equal(await page.getByRole("dialog").getByRole("button", { name: /: niet op school$/ }).count(), 3);
// Dinsdag het laatste lesuur liever geen les: twee keer klikken (niet op school, dan liever niet).
const lastTuesday = page.getByRole("dialog").getByRole("button", { name: /^Dinsdag, lesuur \d+: vrij$/ }).last();
const lastLabel = await lastTuesday.getAttribute("aria-label");
const lastPeriod = Number(lastLabel.match(/lesuur (\d+)/)[1]);
await lastTuesday.click();
await page.getByRole("dialog").getByRole("button", { name: `Dinsdag, lesuur ${lastPeriod}: niet op school` }).click();
await page.getByRole("dialog").getByRole("button", { name: `Dinsdag, lesuur ${lastPeriod}: liever niet` }).waitFor();
await shot("vanafnul-3c-stage");
await page.getByRole("dialog").getByRole("button", { name: "Klaar" }).click();
assert.equal((await page.getByRole("button", { name: "Wanneer 1A niet op school is" }).innerText()).trim(), "3 u niet, 1 u liever niet");
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
await table.waitFor();

// 6. Bewaren kan met een vak zonder leerkracht; na herladen staat alles er nog, nu in de lijst.
await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
await page.reload();
await openData(page);
assert.equal(await page.locator("tbody tr").count(), 11, "na herladen staan de 11 lesopdrachten in de lijst");
await page.getByRole("button", { name: "Lessentabel", exact: true }).click();
assert.equal(await hours("Wiskunde", "1A").inputValue(), "4");
assert.equal(await teacher("Wiskunde", "1A").inputValue(), "");

// 7. De controle meldt de vakken zonder leerkracht, maar een rooster maken kan.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
const note = page.locator("aside [data-unassigned]");
await note.waitFor({ timeout: 30_000 });
assert.match(await note.innerText(), /2 lesopdrachten hebben nog geen leerkracht/);
await page.getByText("Alle lesopdrachten passen in de week").waitFor();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await page.getByRole("button", { name: /^1A/ }).click();
assert.equal(await page.locator("[data-lesson]").count(), 14, "1A heeft haar 14 lesuren");
const wiskunde = page.locator("[data-lesson]", { hasText: /Wiskunde/ }).first();
assert.match(await wiskunde.innerText(), /geen leerkracht/);
assert.match(await wiskunde.innerText(), /Lokaal 1A/, "gewone lessen staan in het lokaal van de klas");
// Maandag de eerste drie lesuren: geen les, want 1A is op stage.
for (const slot of ["0-0", "0-1", "0-2"]) {
  const cell = page.locator(`[role=gridcell][data-slot="${slot}"]`);
  assert.equal(await cell.locator("[data-lesson]").count(), 0, `geen les op ${slot}`);
  assert.match(await cell.innerText(), /niet op school/);
}
// Het laatste lesuur op dinsdag houdt Roostr vrij, en Kwaliteit telt de wens van de klas.
assert.equal(await page.locator(`[role=gridcell][data-slot="1-${lastPeriod - 1}"] [data-lesson]`).count(), 0, "1A heeft dinsdag het laatste lesuur liever geen les");
await shot("vanafnul-4-rooster");
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
const klassen = page.getByRole("region", { name: "Klassen" });
await klassen.getByText("Wensen niet gehaald").waitFor();
assert.equal(await klassen.locator("tr", { hasText: /^1A/ }).locator("[data-class-wishes-broken]").innerText(), "0 van 1");
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();

// 8. De lesverdeling: per leerkracht tegenover de opdracht, per klas wat nog geen leerkracht heeft.
await page.goto(`${page.url().replace(/[?#].*$/, "")}/lesverdeling`);
await page.locator("[data-assignments]").waitFor();
const janssens = page.locator('[data-assignment-teacher="Dhr. Janssens"]');
assert.match(await janssens.innerText(), /lesuren van 20/);
assert.equal(await page.locator('[data-assignment-teacher="Mevr. Jacobs"]').getAttribute("data-state"), "over");
assert.match(await page.locator('[data-assignment-class="1A"]').innerText(), /Wiskunde/);
await shot("vanafnul-5-lesverdeling");

// 6. Een school die de vragen bij het aanmaken invult: 7 lesuren, ook les op woensdagnamiddag, twee klassen
// met elk een klaslokaal, en de vakanties van het volgende schooljaar.
await page.goto(`${base}/scholen`);
await page.getByLabel("Naam van de school").fill("Atelierschool Op Maat");
const choices = page.locator("[data-new-school-choices]");
await choices.getByLabel("Lesuren per dag").selectOption("7");
await choices.getByLabel("Geen les op woensdagnamiddag").uncheck();
await choices.getByLabel("Klassen, als je ze al kent").fill("OV3 Bouw, OV3 Hout");
const holidayChoice = choices.getByLabel("Vlaamse schoolvakanties");
const nextYearLabel = await holidayChoice.locator("option").nth(1).innerText();
await holidayChoice.selectOption({ index: 1 });
await shot("vanafnul-6-vragen");
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
await openData(page);
assert.deepEqual([await count("Klassen"), await count("Lokalen")], ["2", "2"]);
await page.getByRole("button", { name: /^Lokalen/ }).click();
assert.equal(await page.locator('input[value="Lokaal OV3 Bouw"]').count(), 1);
await page.getByRole("button", { name: "Dagindeling" }).click();
await page.getByRole("button", { name: "Woensdag, lesuur 5: vrij" }).waitFor();
assert.equal(await page.getByRole("button", { name: /^Woensdag, lesuur 8/ }).count(), 0, "zeven lesuren");
const startYear = Number(nextYearLabel.match(/(\d{4})-/)[1]);
const holidayRows = page.locator("[data-holidays] [data-holiday]");
assert.ok((await holidayRows.count()) >= 9, "de Vlaamse vakanties staan erin");
assert.match(await page.locator("[data-holidays]").innerHTML(), new RegExp(`${startYear}-1[01]-`), "van het gekozen schooljaar");

// 7. De lessentabel staat al in Excel: plakken neemt vakken, lesuren en leerkrachten in één keer over. Een nieuwe klas
// en nieuwe leerkrachten komen erbij, de totaalrij valt weg en een cel zonder aantal lesuren wordt gemeld.
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
if (await page.getByRole("button", { name: "Lessentabel", exact: true }).count()) await page.getByRole("button", { name: "Lessentabel", exact: true }).click();
await table.waitFor();
await page.getByRole("button", { name: "Plak je tabel uit Excel" }).click();
const paste = page.locator("[data-lesson-paste]");
// Nog geen tabel in Excel: een blad met de klassen en een vakkenlijst die bij OV3 past, om in te vullen.
const template = await downloadWorkbook(page, paste.getByRole("button", { name: "Download een Excel-blad om in te vullen" }));
assert.equal(template.name, "roostr-lessentabel-invullen.xlsx");
assert.deepEqual(template.sheets, ["Lessentabel", "Uitleg"]);
assert.ok(template.text.includes("OV3 Bouw") && template.text.includes("OV3 Hout") && template.text.includes("Project algemene vakken"), "klassen en OV3-vakken");
await paste.getByLabel("Tabel uit Excel").fill(
  [
    "Vak\tOV3 Bouw\tOV3 Hout\tOV3 Zorg",
    "Nederlands\t3 Mevr. Claes\t3 Mevr. Claes\t2",
    "Atelier\t12 Dhr. Bouwmans\t12 HOU\t",
    "LO\tveel\t2\t2",
    "Totaal\t15\t17\t4",
  ].join("\n"),
);
await paste.locator('[data-lesson-paste-preview="7"]').getByText("7 lesopdrachten in 3 vakken voor 3 klassen (OV3 Bouw, OV3 Hout, OV3 Zorg).").waitFor();
await paste.getByText("Nieuwe klassen: OV3 Zorg.").waitFor();
await paste.locator("[data-lesson-paste-new-teachers]").getByText(/^Nieuwe leerkrachten: Mevr\. Claes, Dhr\. Bouwmans, HOU\./).waitFor();
await paste.locator('[data-lesson-paste-problems="1"]').getByText('LO, OV3 Bouw: "veel" begint niet met een aantal lesuren').waitFor();
await shot("vanafnul-7-plakken");
await paste.getByRole("button", { name: "In de tabel zetten" }).click();
await status.getByText("7 lesopdrachten in de lessentabel gezet, 1 nieuwe klas, 3 nieuwe leerkrachten. Kijk de tabel na en bewaar.").waitFor();
assert.deepEqual([await count("Lesopdrachten"), await count("Leerkrachten"), await count("Klassen")], ["7", "3", "3"]);
assert.equal(await hours("Atelier", "OV3 Bouw").inputValue(), "12");
assert.equal(await teacher("Nederlands", "OV3 Hout").evaluate((el) => el.selectedOptions[0].text.trim().split(" (")[0]), "Mevr. Claes");

// En terug naar Excel: dezelfde vorm, zodat je de tabel daar kan aanvullen en opnieuw plakken.
await context.grantPermissions(["clipboard-read", "clipboard-write"]);
await page.getByRole("button", { name: "Kopieer de tabel voor Excel" }).click();
await status.getByText("De lessentabel staat klaar om te plakken.", { exact: false }).waitFor();
const copied = await page.evaluate(() => navigator.clipboard.readText());
assert.deepEqual(copied.split("\n"), [
  "Vak\tOV3 Bouw\tOV3 Hout\tOV3 Zorg",
  "Nederlands\t3 Mevr. Claes\t3 Mevr. Claes\t2",
  "Atelier\t12 Dhr. Bouwmans\t12 HOU\t",
  "LO\t\t2\t2",
  "Totaal\t15\t17\t4",
]);

// Een code die Roostr niet herkent: zelf kiezen wie het is, dan komt er geen nieuwe leerkracht bij.
await page.getByRole("button", { name: "Plak je tabel uit Excel" }).click();
await paste.getByLabel("Tabel uit Excel").fill("Vak\tOV3 Zorg\nAtelier\t10 Mr. B");
await paste.locator("[data-lesson-paste-new-teachers]").getByText(/^Nieuwe leerkrachten: Mr\. B\./).waitFor();
await paste.getByLabel("Wie is Mr. B?").selectOption({ label: "Dhr. Bouwmans" });
await paste.locator("[data-lesson-paste-new-teachers]").waitFor({ state: "detached" });
await paste.getByRole("button", { name: "In de tabel zetten" }).click();
await status.getByText("1 lesopdracht in de lessentabel gezet. Kijk de tabel na en bewaar.").waitFor();
assert.deepEqual([await count("Lesopdrachten"), await count("Leerkrachten")], ["8", "3"]);
assert.equal(await teacher("Atelier", "OV3 Zorg").evaluate((el) => el.selectedOptions[0].text.trim().split(" (")[0]), "Dhr. Bouwmans");

await browser.close();
console.log("Alle controles geslaagd.");

// De keuze "alleen de lesuren van 1A" in de lijst van een klas.
async function optionValue(name, mode) {
  return page
    .getByLabel(`Vakken voor ${name} overnemen van een andere klas`)
    .locator("option")
    .evaluateAll((options, m) => options.find((o) => o.value.startsWith(`${m}:`) && o.text.trim().startsWith("1A")).value, mode);
}
