// End-to-end controle van gegevens invoeren en importeren.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/gegevens.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

import { openData } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
page.on("dialog", (d) => d.accept());

// Account en een lege school.
await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Ria Roostermaker");
await page.getByLabel("E-mailadres").fill(`ria-data-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Basisschool De Lege Lei");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = page.url();
await page.getByText("Deze school heeft nog geen lesopdrachten").waitFor();
assert.equal(await page.getByRole("button", { name: "Rooster maken" }).count(), 0);

// Lesopdrachten plakken uit Excel: leerkrachten en klassen komen er vanzelf bij.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
const lessons = [
  "Vak\tDocent\tKlas\tUren\tLokaal\tCluster",
  "Wiskunde\tMevr. Peeters\t1A\t4\t\t",
  "Wiskunde\tMevr. Peeters\t1B\t4\t\t",
  "Nederlands\tDhr. Janssens\t1A\t5\t\t",
  "Nederlands\tDhr. Janssens\t1B\t5\t\t",
  "LO\tDhr. Willems\t1A + 1B\t2\tSporthal\t",
  "Frans\t\t1A\t3\t\t",
].join("\n");
await page.getByLabel("Geplakte gegevens").fill(lessons);
await page.getByRole("button", { name: "6 rijen importeren" }).click();
await page.getByText("6 lesopdrachten toegevoegd, 3 nieuwe leerkrachten, 2 nieuwe klassen").waitFor();
// Frans heeft nog geen leerkracht: de les komt mee en de leerkracht kies je later.
await page.getByText("Rij 7: nog geen leerkracht, kies er later een").waitFor();
await shot("1-import");
await page.getByRole("button", { name: "Sluiten" }).click();

// Lokalen via CSV-tekst met puntkomma's, zonder kopregel.
await page.getByRole("button", { name: /^Lokalen/ }).click();
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
await page.getByLabel("Geplakte gegevens").fill("A101;klas;28\nA102;klas;28\nSporthal;turnzaal;60");
await page.getByRole("button", { name: "3 rijen importeren" }).click();
await page.getByText("3 lokalen toegevoegd").waitFor();
await page.getByRole("button", { name: "Sluiten" }).click();

// Met de hand: een lesopdracht bijmaken en invullen.
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
// Na het inlezen staan de lesopdrachten in de lijst; de lessentabel staat ernaast.
assert.equal(await page.getByRole("button", { name: "Lijst", exact: true }).getAttribute("aria-pressed"), "true");
// De les zonder leerkracht valt op en krijgt hier haar leerkracht.
const frans = page.locator("tbody tr", { has: page.locator('input[aria-label="Vak"][value="Frans"]') });
assert.equal(await frans.getByLabel("Leerkracht").inputValue(), "", "Frans heeft nog geen leerkracht");
await frans.getByLabel("Leerkracht").selectOption({ label: "Dhr. Janssens" });
await page.getByRole("button", { name: "Lesopdracht toevoegen" }).click();
const lastRow = page.locator("tbody tr").last();
await lastRow.getByLabel("Vak").fill("Muziek");
await lastRow.getByLabel("Uren per week").fill("2");
await lastRow.getByLabel("Leerkracht").selectOption({ label: "Dhr. Willems" });

// Beschikbaarheid: Peeters kan maandag het 1ste uur niet.
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
await page.getByRole("button", { name: "Altijd beschikbaar" }).first().click();
await page.getByRole("button", { name: "Maandag, lesuur 1: vrij" }).click();
await page.getByRole("button", { name: "Maandag, lesuur 1: niet beschikbaar" }).waitFor();
// Een heel lesuur in één klik: lesuur 8 op elke dag (woensdag 8 is gesloten) niet, liever niet en weer vrij.
await page.getByRole("button", { name: "Zet lesuur 8 op elke dag op niet beschikbaar" }).click();
await page.getByRole("button", { name: "Dinsdag, lesuur 8: niet beschikbaar" }).waitFor();
assert.equal(await page.getByRole("button", { name: /lesuur 8: niet beschikbaar$/ }).count(), 4);
await page.getByRole("button", { name: "Zet lesuur 8 op elke dag op liever niet" }).click();
await page.getByRole("button", { name: "Vrijdag, lesuur 8: liever niet" }).waitFor();
await page.getByRole("button", { name: "Zet lesuur 8 op elke dag op vrij" }).click();
await page.getByRole("button", { name: "Vrijdag, lesuur 8: vrij" }).waitFor();
// En een hele dag: door elkaar wordt alles niet beschikbaar.
await page.getByRole("button", { name: "Zet de hele maandag op niet beschikbaar" }).click();
await page.getByRole("button", { name: "Maandag, lesuur 8: niet beschikbaar" }).waitFor();
assert.equal(await page.getByRole("button", { name: /^Maandag, lesuur \d: niet beschikbaar$/ }).count(), 8);
await page.getByRole("button", { name: "Zet de hele maandag op liever niet" }).click();
await page.getByRole("button", { name: "Zet de hele maandag op vrij" }).click();
await page.getByRole("button", { name: "Maandag, lesuur 1: vrij" }).click();
await page.getByRole("button", { name: "Maandag, lesuur 1: niet beschikbaar" }).waitFor();
await shot("2-beschikbaarheid");
await page.getByRole("button", { name: "Klaar" }).click();
await page.getByRole("button", { name: "1 u niet" }).waitFor();

// Overzicht van de beschikbaarheid van iedereen: maandag lesuur 1 toont Peeters, en via de naam pas je die aan.
await page.getByRole("button", { name: "Overzicht van de beschikbaarheid" }).click();
const overview = page.locator("[data-availability-overview]");
await overview.getByRole("button", { name: /^Maandag, lesuur 1: / }).click();
await overview.locator("[data-slot-details]").getByRole("button", { name: "Mevr. Peeters" }).click();
await page.getByRole("heading", { name: "Beschikbaarheid van Mevr. Peeters" }).waitFor();
await page.getByRole("button", { name: "Klaar" }).click();
await page.getByRole("heading", { name: "Beschikbaarheid van iedereen" }).waitFor();
assert.ok(await overview.locator("[data-tight-count]").count(), "het overzicht zegt of er genoeg leerkrachten zijn");
await shot("2a-overzicht-beschikbaarheid");
await page.getByRole("button", { name: "Sluiten" }).click();
await overview.waitFor({ state: "detached" });

// Lessen overdragen: alles van Willems naar een nieuwe interim, en daarna weer terug.
const transfer = page.locator("[data-transfer]");
const teacherRow = (name) => page.locator(`input[aria-label="Naam"][value="${name}"]`);
await page.getByRole("button", { name: "Lessen van Dhr. Willems overdragen" }).click();
await transfer.getByText("2 lesopdrachten (4 lesuren per week)").waitFor();
await transfer.getByLabel("Naar").selectOption({ label: "Een nieuwe leerkracht…" });
await transfer.getByLabel("Naam van de nieuwe leerkracht").fill("Mevr. Interim");
await transfer.getByRole("button", { name: "Overdragen" }).click();
await teacherRow("Mevr. Interim").waitFor();
assert.equal(await page.getByRole("button", { name: "Lessen van Dhr. Willems overdragen" }).count(), 0, "Willems heeft geen lessen meer");
await page.getByRole("button", { name: "Lessen van Mevr. Interim overdragen" }).click();
await transfer.getByLabel("Naar").selectOption({ label: "Dhr. Willems" });
await transfer.getByLabel("Mevr. Interim daarna uit de lijst halen").check();
await shot("2b-overdragen");
await transfer.getByRole("button", { name: "Overdragen" }).click();
await teacherRow("Mevr. Interim").waitFor({ state: "detached" });
await page.getByRole("button", { name: "Lessen van Dhr. Willems overdragen" }).waitFor();

// Dagindeling: woensdag lesuur 5 is al gesloten; een 9de lesuur erbij en weer weg.
await page.getByRole("button", { name: "Dagindeling" }).click();
await page.getByRole("button", { name: "Woensdag, lesuur 5: geen les" }).waitFor();
await page.getByRole("button", { name: "Zet de hele vrijdag op geen les" }).click();
await page.getByRole("button", { name: "Vrijdag, lesuur 3: geen les" }).waitFor();
await page.getByRole("button", { name: "Zet de hele vrijdag op vrij" }).click();
await page.getByRole("button", { name: "Vrijdag, lesuur 3: vrij" }).waitFor();
await page.getByRole("button", { name: "Lesuur toevoegen" }).click();
await page.getByLabel("Begin van lesuur 9").waitFor();
await page.getByRole("button", { name: "Laatste lesuur verwijderen" }).click();
await shot("3-dagindeling");

// Bewaren, en na herladen staat alles er nog.
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
await shot("4-lesopdrachten");
await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
await page.reload();
await openData(page);
await page.locator("tbody tr").first().waitFor();
assert.equal(await page.locator("tbody tr").count(), 7, "7 lesopdrachten na herladen");
assert.equal(await page.locator("tbody tr").last().getByLabel("Vak").inputValue(), "Muziek");

// Een rooster maken met de eigen gegevens: Peeters staat maandag het 1ste uur niet ingepland.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await page.getByRole("tab", { name: "Leerkrachten" }).click();
await page.getByRole("button", { name: /^Mevr\. Peeters/ }).click();
assert.equal(await page.locator("[data-lesson]").count(), 8, "Peeters heeft 8 lesuren");
const firstCell = page.getByRole("gridcell").first();
assert.equal(await firstCell.locator("[data-lesson]").count(), 0, "les op een uur dat ze niet kan");
await shot("5-rooster");

// Muziek wordt een blokuur: het bestaande rooster past dan niet meer, en dat wordt gemeld.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.locator("tbody tr").last().getByLabel("Aantal blokken").fill("1");
await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
const stale = page.locator("[data-conflicts]");
await stale.waitFor();
assert.match(await stale.innerText(), /Muziek \(.*\) heeft een blokuur nodig/);
await shot("6-rooster-past-niet-meer");

// Opnieuw berekenen lost het op: Muziek staat nu twee lesuren na elkaar.
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
await page.getByText(/verschoven tegenover het vorige rooster/).waitFor({ timeout: 60_000 });
assert.equal(await stale.count(), 0, "geen conflicten meer na herberekenen");
await page.getByRole("tab", { name: "Leerkrachten" }).click();
await page.getByRole("button", { name: /^Dhr\. Willems/ }).click();
const muziek = (
  await page
    .locator("[role=gridcell]", { has: page.locator("[data-lesson]", { hasText: "Muziek" }) })
    .evaluateAll((cells) => cells.map((c) => c.dataset.slot))
).map((slot) => slot.split("-").map(Number));
assert.equal(muziek.length, 2);
assert.ok(muziek[0][0] === muziek[1][0] && Math.abs(muziek[0][1] - muziek[1][1]) === 1, "Muziek is een blokuur");

// Een leeg vak wordt geweigerd met een leesbare melding.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.locator("tbody tr").first().getByLabel("Vak").fill("");
await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await page.getByText("Lesopdrachten, rij 1: Een naam mag niet leeg zijn.").waitFor();
await page.getByRole("button", { name: "Ongedaan maken", exact: true }).click();

// Twee tabbladen: wie als tweede bewaart, overschrijft de eerste niet.
const other = await context.newPage();
await other.goto(schoolUrl);
await openData(other);
await other.locator("tbody tr").first().getByLabel("Uren per week").fill("3");
await other.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await other.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
await page.locator("tbody tr").first().getByLabel("Uren per week").fill("6");
await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
// Allebei een ander aantal uren voor dezelfde les: Roostr vraagt welke versie blijft. Later beslissen
// bewaart niets en laat je eigen wijziging op het scherm staan.
const merge = page.locator("[data-merge-dialog]");
await merge.getByText("Je wijzigde hetzelfde in een ander tabblad").waitFor();
assert.ok(await merge.getByLabel(/^Jouw versie: 6$/).isChecked());
await merge.getByLabel(/^Versie uit je andere tabblad: 3$/).waitFor();
await merge.getByRole("button", { name: "Later beslissen" }).click();
await merge.waitFor({ state: "detached" });
assert.equal(await page.locator("tbody tr").first().getByLabel("Uren per week").inputValue(), "6");

// Vorige versies: zien wat er veranderde en de versie van voor "3 uren per week" terugzetten.
await other.getByRole("link", { name: "Vorige versies van de gegevens" }).click();
const history = other.locator("[data-data-history]");
await history.waitFor();
const latest = history.locator("[data-data-version]").first();
const now = Number(await latest.getAttribute("data-data-version"));
await latest.getByText("Nu in gebruik").waitFor();
assert.equal(await latest.locator("[data-changes]").innerText(), `Tegenover versie ${now - 1}: 1 lesopdracht gewijzigd.`);
assert.ok((await history.locator("[data-data-version]").count()) >= 3, "de vorige versies staan erbij");
if (shots) await other.screenshot({ path: `${shots}/7-vorige-versies.png`, fullPage: true });
other.once("dialog", (d) => void d.accept());
await history.locator(`[data-data-version="${now - 1}"]`).getByRole("button", { name: "Deze versie terugzetten" }).click();
await other.waitForURL(/teruggezet=/);
await openData(other);
assert.notEqual(await other.locator("tbody tr").first().getByLabel("Uren per week").inputValue(), "3", "de uren van voor de wijziging");
await other.goto(`${schoolUrl}/gegevens/geschiedenis`);
await history.locator(`[data-data-version="${now + 1}"]`).getByText("Nu in gebruik").waitFor();

await browser.close();
console.log("Alle controles geslaagd.");
