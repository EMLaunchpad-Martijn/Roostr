// End-to-end controle van het examenrooster: periode kiezen, examens uit de lessentabel halen,
// verdelen zonder dat een klas twee examens tegelijk heeft, met de hand verplaatsen, toezichten en lokalen verdelen,
// bewaren, Excel, en een leerkracht ziet de examens van de eigen vakken en haar toezichten, ook bij "Mijn dag".
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/examens.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { downloadWorkbook } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-ex-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const katrien = { name: "Katrien Peeters", email: `katrien-ex-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

async function signUp(person, next = "/scholen") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await page.goto(`${base}/login?mode=registreren&next=${encodeURIComponent(next)}`);
  await page.getByLabel("Naam").fill(person.name);
  await page.getByLabel("E-mailadres").fill(person.email);
  await page.getByLabel("Wachtwoord").fill(person.password);
  await page.getByRole("button", { name: "Account maken" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

// 1. Een school met de demogegevens en een gepubliceerd rooster (voor Mijn dag).
const ria = await signUp(owner);
await ria.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();

// 2. De periode: van maandag 14 tot vrijdag 25 juni 2027, alleen voormiddagen: tien momenten.
await ria.getByRole("link", { name: "Examens", exact: true }).click();
await ria.waitForURL(/\/examens$/);
await ria.getByLabel("Naam van het examenrooster").fill("Examens juni");
await ria.getByLabel("Eerste examendag").fill("2027-06-14");
await ria.getByLabel("Laatste examendag").fill("2027-06-25");
await ria.getByRole("button", { name: "Momenten maken" }).click();
await ria.locator('[data-exam-moments="10"]').waitFor();
// Vrijdag 25 juni weglaten: negen momenten.
await ria.getByRole("button", { name: "vrijdag 25 juni 2027, voormiddag weglaten" }).click();
await ria.locator('[data-exam-moments="9"]').waitFor();

// 3. Examens uit de lessentabel: vakken met minstens 3 lesuren, parallelle klassen samen.
await ria.getByLabel("Minimum lesuren voor een examen").selectOption("3");
await ria.getByRole("button", { name: "Examens uit de lessentabel" }).click();
const made = Number(/^(\d+) examen/.exec(await ria.getByRole("status").innerText())[1]);
assert.ok(made >= 4, `${made} examens`);
assert.equal(await ria.locator("[data-exam]").count(), made);
// Een examen met de hand erbij.
await ria.getByLabel("Vak van een nieuw examen").fill("Projectwerk");
await ria.getByLabel("Klas van een nieuw examen").selectOption({ label: "1A" });
await ria.getByRole("button", { name: "Examen toevoegen" }).click();
await ria.locator('[data-exam="Projectwerk 1A"]').waitFor();

// 4. Verdelen: elk examen een moment, geen klas twee tegelijk.
await ria.getByRole("button", { name: "Examens verdelen" }).click();
await ria.getByText(`Alle ${made + 1} examens hebben een moment.`, { exact: false }).waitFor();
assert.equal(await ria.locator("[data-exam-issues]").count(), 0);
const project = await ria.locator("[data-exam-cell]", { hasText: "Projectwerk" }).getAttribute("data-exam-cell");
assert.match(project, /^1A 2027-06-/);
await shot(ria, "examens-1-verdeeld");

// 5. Met de hand Projectwerk op hetzelfde moment als een ander examen van 1A: Roostr waarschuwt.
await ria.getByText("Een examen verplaatsen").click();
const other = ria.locator("[data-exam-cell^='1A ']").filter({ hasNotText: "Projectwerk" }).filter({ hasText: /\S/ }).first();
const [, date, part] = (await other.getAttribute("data-exam-cell")).split(" ");
const select = ria.getByLabel("Moment van Projectwerk voor 1A");
// De keuzes staan in dezelfde volgorde als de rijen van het rooster.
const momentIds = await select.locator("option").evaluateAll((options) => options.map((o) => o.value).filter(Boolean));
const rows = await ria.locator("[data-exam-moment]").evaluateAll((trs) => trs.map((tr) => tr.getAttribute("data-exam-moment")));
await select.selectOption(momentIds[rows.indexOf(`${date} ${part}`)]);
await ria.locator("[data-exam-issues]").getByText(/^1A heeft .* twee examens: /).first().waitFor();
// Opnieuw verdelen lost het op; dan bewaren.
await ria.getByRole("button", { name: "Examens verdelen" }).click();
await ria.locator("[data-exam-issues]").waitFor({ state: "detached" });

// 5b. Toezichten: elke klas met een examen krijgt een toezichter, niemand bij twee klassen tegelijk.
await ria.getByRole("button", { name: "Toezichten verdelen" }).click();
await ria.getByText("Elk examen heeft een toezichter (", { exact: false }).waitFor();
await ria.locator('[data-open-duties="0"]').waitFor();
assert.equal(await ria.locator("[data-duty-issues]").count(), 0);
// Een moment met minstens twee klassen: Mevr. Peeters bij allebei geeft een waarschuwing.
const dutySelect = 'select[aria-label^="Toezicht "]';
const busyRow = ria.locator("[data-exam-duties] tbody tr").filter({ has: ria.locator(dutySelect).nth(1) }).first();
const [firstSeat, secondSeat] = [busyRow.locator(dutySelect).nth(0), busyRow.locator(dutySelect).nth(1)];
await firstSeat.selectOption({ label: "Mevr. Peeters" });
await secondSeat.selectOption({ label: "Mevr. Peeters" });
await ria.locator("[data-duty-issues]").getByText(/^Mevr\. Peeters houdt .* toezicht bij /).waitFor();
// De tweede weer leeg; "Toezichten verdelen" vult alleen die plaats aan en laat Mevr. Peeters staan.
await secondSeat.selectOption("");
await ria.locator('[data-open-duties="1"]').waitFor();
await ria.getByRole("button", { name: "Toezichten verdelen" }).click();
await ria.locator('[data-open-duties="0"]').waitFor();
assert.equal(await ria.locator("[data-duty-issues]").count(), 0);
assert.equal(await firstSeat.locator("option:checked").innerText(), "Mevr. Peeters");
assert.notEqual(await secondSeat.locator("option:checked").innerText(), "Mevr. Peeters");
const peetersDuty = (await firstSeat.getAttribute("aria-label")).match(/(\d+) juni 2027/)[1];

// 5c. Lokalen: elke klas een gewoon klaslokaal, nooit twee klassen samen.
await ria.getByRole("button", { name: "Lokalen verdelen" }).click();
await ria.locator('[data-open-rooms="0"]').waitFor();
const roomSelect = 'select[aria-label^="Lokaal "]';
const chosen = await ria.locator(roomSelect).evaluateAll((all) => all.map((s) => [s.getAttribute("aria-label").split(" ").slice(2).join(" "), s.selectedOptions[0].text]));
assert.ok(chosen.every(([, room]) => /^A10\d$/.test(room)), JSON.stringify(chosen));
const perMoment = new Map();
for (const [moment, room] of chosen) perMoment.set(moment + room, (perMoment.get(moment + room) ?? 0) + 1);
assert.ok([...perMoment.values()].every((n) => n === 1), "geen twee klassen in één lokaal");
// Twee klassen samen in de sporthal (60 plaatsen) mag; samen in een klaslokaal van 28 niet.
const [roomA, roomB] = [busyRow.locator(roomSelect).nth(0), busyRow.locator(roomSelect).nth(1)];
await roomA.selectOption({ label: "Sporthal" });
await roomB.selectOption({ label: "Sporthal" });
assert.equal(await ria.locator("[data-room-issues]").count(), 0);
await roomA.selectOption({ label: "A106" });
await roomB.selectOption({ label: "A106" });
await ria.locator("[data-room-issues]").getByText(/^A106 is .* te klein voor .* \(48 leerlingen, plaats voor 28\)\.$/).waitFor();
await roomB.selectOption({ label: "Sporthal" });
await ria.locator("[data-room-issues]").waitFor({ state: "detached" });
const peetersRoom = await roomA.locator("option:checked").innerText();
await shot(ria, "examens-2-toezichten");
await ria.getByRole("button", { name: "Examenrooster bewaren" }).click();
await ria.getByText("Het examenrooster is bewaard.").waitFor();

// 6. Na herladen staat alles er nog; naar Excel.
await ria.reload();
await ria.getByRole("heading", { name: "Examens juni", level: 1 }).waitFor();
assert.equal(await ria.locator("[data-exam-moment]").count(), 9);
const book = await downloadWorkbook(ria, ria.getByRole("button", { name: "Naar Excel" }));
assert.equal(book.name, "sint-jozefscollege-examens.xlsx");
assert.deepEqual(book.sheets, ["Examenrooster", "Lijst", "Toezichten en lokalen"]);
assert.ok(book.text.includes("Mevr. Peeters") && !book.text.includes("nog niemand") && book.text.includes("Sporthal"), "toezichten en lokalen in Excel");
assert.ok(Number(await ria.locator("[data-exam-duties]").getAttribute("data-exam-duties")) > 0, "toezichten bewaard");
assert.ok(book.logo && book.text.includes("Examens juni Sint-Jozefscollege") && book.text.includes("Projectwerk"), book.text.slice(0, 300));

// 7. Katrien (Mevr. Peeters) ziet de examens van haar vakken, en kan niets wijzigen.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(katrien.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const invite = await ria.locator("li, tr", { hasText: katrien.email }).last().locator("code").innerText();
const kp = await signUp(katrien, new URL(invite).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
await kp.goto(`${schoolUrl}/examens`);
await kp.getByRole("heading", { name: "Examens van jouw vakken" }).waitFor();
const mine = Number(await kp.locator("[data-my-exams]").getAttribute("data-my-exams"));
assert.ok(mine > 0, "Mevr. Peeters heeft examens");
assert.equal(await kp.locator("[data-exam-setup]").count(), 0);
const first = (await kp.locator("[data-my-exams] li").first().innerText()).match(/(\d+) juni 2027/)[1];

// Ze ziet ook haar toezichten, en de tabel met toezichten zonder keuzelijsten.
const duties = Number(await kp.locator("[data-my-exam-duties]").getAttribute("data-my-exam-duties"));
assert.ok(duties >= 1, "Mevr. Peeters houdt toezicht");
assert.equal(await kp.locator("[data-exam-duties] select").count(), 0);
await kp.locator("[data-exam-duties] td", { hasText: "Mevr. Peeters" }).first().waitFor();

// 8. Bij Mijn dag staat het examen in de voormiddag, en het toezicht op de dag ervan.
await kp.goto(`${schoolUrl}/mijn-dag?datum=2027-06-${first.padStart(2, "0")}`);
await kp.locator("[data-entry]", { hasText: "Examen " }).first().waitFor();
await kp.goto(`${schoolUrl}/mijn-dag?datum=2027-06-${peetersDuty.padStart(2, "0")}`);
const dutyEntry = kp.locator("[data-entry]", { hasText: "Toezicht examen " }).first();
await dutyEntry.waitFor();
assert.ok((await dutyEntry.innerText()).includes(peetersRoom), `lokaal ${peetersRoom} bij Mijn dag`);

await browser.close();
console.log(`Examens: ${made + 1} examens verdeeld; Mevr. Peeters heeft er ${mine} en houdt ${duties} keer toezicht.`);
console.log("Alle controles geslaagd.");
