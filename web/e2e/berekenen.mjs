// End-to-end controle van een grote school: berekenen op de achtergrond met
// voortgang en een stopknop, deeltijdse leerkrachten en vaste lokalen.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/berekenen.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
page.on("dialog", (d) => d.accept());

// Een school met 10 klassen van 32 lesuren: te groot om in een paar seconden af te ronden.
const curriculum = [
  ["Nederlands", 5, ""], ["Wiskunde", 4, ""], ["Frans", 3, ""], ["Engels", 2, ""],
  ["Natuurwetenschappen", 2, "labo"], ["Techniek", 2, "techniek"], ["Geschiedenis", 2, ""],
  ["Aardrijkskunde", 2, ""], ["LO", 2, "sport"], ["Godsdienst", 2, ""], ["Muziek", 1, ""],
  ["Beeld", 1, ""], ["Mens & samenleving", 2, ""], ["ICT", 2, "computer"],
];
const classNames = Array.from({ length: 10 }, (_, i) => `${1 + Math.floor(i / 4)}${"ABCD"[i % 4]}`);
const rows = ["Vak\tDocent\tKlas\tUren\tLokaal"];
for (const [subject, hours, kind] of curriculum) {
  classNames.forEach((name, i) => {
    // Een leerkracht geeft een vak aan zoveel klassen als in een opdracht van 20 lesuren past.
    const teacher = `${subject} ${1 + Math.floor((i * hours) / 20)}`;
    rows.push([subject, teacher, name, hours, kind].join("\t"));
  });
}
const roomRows = [
  ...classNames.map((_, i) => `A${101 + i};klas;28`),
  "Labo 1;labo;28", "Labo 2;labo;28", "Technieklokaal 1;techniek;28", "Technieklokaal 2;techniek;28",
  "Sporthal 1;sport;60", "Sporthal 2;sport;60", "Computerklas 1;computer;28", "Computerklas 2;computer;28",
];

// Account en een lege school.
await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Ria Roostermaker");
await page.getByLabel("E-mailadres").fill(`ria-groot-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Atheneum De Grote Lei");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
const schoolId = page.url().split("/").pop();

await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
await page.getByLabel("Geplakte gegevens").fill(rows.join("\n"));
await page.getByRole("button", { name: `${rows.length - 1} rijen importeren` }).click();
await page.getByText(/140 lesopdrachten toegevoegd/).waitFor();
await page.getByRole("button", { name: "Sluiten" }).click();
await page.getByRole("button", { name: /^Lokalen/ }).click();
await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
await page.getByLabel("Geplakte gegevens").fill(roomRows.join("\n"));
await page.getByRole("button", { name: `${roomRows.length} rijen importeren` }).click();
await page.getByText(`${roomRows.length} lokalen toegevoegd`).waitFor();
await page.getByRole("button", { name: "Sluiten" }).click();

// Een deeltijdse leerkracht met een eigen lokaal, en een klas met een vast lokaal.
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
const teacherRow = page.locator("tbody tr", { has: page.locator('input[aria-label="Naam"][value="Engels 1"]') });
await teacherRow.getByLabel("Maximum dagen per week").fill("3");
await teacherRow.getByLabel("Eigen lokaal").selectOption({ label: "A110" });
await page.getByRole("button", { name: /^Klassen/ }).click();
const classRow = page.locator("tbody tr", { has: page.locator('input[aria-label="Naam"][value="1A"]') });
await classRow.getByLabel("Vast lokaal").selectOption({ label: "A101" });
await shot("1-klassen");
await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });

// Berekenen: de voortgang verschijnt, en stoppen geeft het beste rooster tot dan toe.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
assert.match(await page.getByLabel("Rekentijd").inputValue(), /grondig/);
await page.getByLabel("Rekentijd").selectOption("maximaal");
await page.getByRole("button", { name: "Rooster maken" }).click();
const progress = page.locator("[data-progress]");
await progress.getByText(/Beste rooster tot nu toe: \d+ strafpunt/).waitFor({ timeout: 60_000 });
await shot("2-voortgang");
const started = Date.now();
await progress.getByRole("button", { name: "Stop en gebruik dit rooster" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
assert.ok(Date.now() - started < 60_000, "stoppen duurt geen minuut");
await page.getByText("Rooster gevonden").waitFor();
assert.equal(await progress.count(), 0, "de voortgang verdwijnt na het stoppen");
assert.equal(await page.locator("[data-conflicts]").count(), 0, "het gestopte rooster overtreedt geen regels");
assert.equal(await page.locator("[data-lesson]").count(), 32, "klas 1A toont haar 32 lesuren");
await shot("3-gestopt");

// De deeltijdse leerkracht staat op hoogstens drie dagen, in het eigen lokaal waar het kan.
await page.getByRole("tab", { name: "Leerkrachten" }).click();
await page.getByRole("button", { name: /^Engels 1/ }).click();
const days = new Set(
  await page
    .locator("[role=gridcell]", { has: page.locator("[data-lesson]") })
    .evaluateAll((cells) => cells.map((c) => c.dataset.slot.split("-")[0])),
);
assert.ok(days.size >= 1 && days.size <= 3, `Engels 1 komt ${days.size} dagen`);
await shot("4-deeltijds");

// Kwaliteit toont de kolom voor het eigen lokaal.
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
await page.getByText("Niet in eigen lokaal").first().waitFor();
await shot("5-kwaliteit");

// Is de rekentijd op zonder rooster, dan kan je met één klik grondiger opnieuw rekenen.
// De rekendienst wordt hier nagebootst: zo'n school laat zich niet betrouwbaar namaken.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByLabel("Rekentijd").selectOption("snel");
const asked = [];
await page.route("**/api/solve/jobs", async (route) => {
  const body = route.request().postDataJSON();
  asked.push(body.problem.time_limit_s);
  await route.fulfill({
    json: {
      id: "nagebootst",
      state: "klaar",
      elapsed_s: body.problem.time_limit_s,
      time_limit_s: body.problem.time_limit_s,
      best_penalty: null,
      solutions: 0,
      solution: {
        status: "geen_oplossing_gevonden",
        placements: [],
        score: null,
        issues: [{ code: "tijd_op", message: `Binnen ${body.problem.time_limit_s} seconden is geen rooster gevonden. Probeer een langere rekentijd.` }],
        wall_time_s: body.problem.time_limit_s,
      },
    },
  });
});
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
await page.getByText("Geen rooster gevonden binnen de tijd").waitFor();
await page.getByRole("button", { name: "Opnieuw, grondig (tot 2 minuten)" }).click();
await page.getByRole("button", { name: "Opnieuw, zeer grondig (tot 5 minuten)" }).waitFor();
assert.deepEqual(asked, [20, 120]);
assert.match(await page.getByLabel("Rekentijd").inputValue(), /grondig/);
await shot("6-opnieuw-grondiger");
await page.unroute("**/api/solve/jobs");

// Kreeg de rekendienst weinig rekenkracht (een gratis server), dan raadt Roostr aan om grondiger te rekenen.
// De echte berekening loopt; alleen het antwoord zegt dat er maar 0,1 processor was.
const polled = (url) => /\/api\/solve\/jobs\/[^/]+$/.test(url.pathname);
await page.route(polled, async (route) => {
  const response = await route.fetch();
  const json = await response.json();
  if (json.solution) json.solution = { ...json.solution, status: "goed", cpu_used: 0.1 };
  await route.fulfill({ response, json });
});
await page.getByLabel("Rekentijd").selectOption("snel");
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
const slow = page.locator("[data-slow-solve]");
await slow.getByText("gemiddeld 0,1 processor").waitFor({ timeout: 60_000 });
await shot("7-weinig-rekenkracht");
await slow.getByRole("button", { name: "Opnieuw, grondig (tot 2 minuten)" }).click();
await progress.getByRole("button", { name: "Stop en gebruik dit rooster" }).click({ timeout: 60_000 });
await page.getByText("Rooster gevonden").waitFor({ timeout: 60_000 });
await page.unroute(polled);

// Een berekening hoort bij één school: een verzonnen of vreemd nummer werkt niet.
const api = (path, init) =>
  page.evaluate(
    async ([p, i]) => {
      const res = await fetch(p, i);
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    [path, init],
  );
const fake = "0123456789abcdef0123456789abcdef";
assert.equal((await api(`/api/solve/jobs/${fake}?school=${schoolId}`)).status, 404);
assert.equal((await api(`/api/solve/jobs/${fake}.abc?school=${schoolId}`)).status, 404);
assert.equal((await api(`/api/solve/jobs/${fake}.abc/stop?school=${schoolId}`, { method: "POST" })).status, 404);
assert.equal((await api(`/api/solve/jobs/${fake}.abc?school=een-andere-school`)).status, 403);
const json = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
assert.equal((await api("/api/solve/jobs", json({ organizationId: "een-andere-school", problem: {} }))).status, 403);
assert.equal((await api("/api/solve/jobs", json({ organizationId: schoolId, problem: { lessons: "fout" } }))).status, 400);

// Zonder account: geen berekeningen op de achtergrond, en de demo alleen voor kleine scholen.
const anonymous = await browser.newContext();
const visitor = await anonymous.newPage();
await visitor.goto(base);
const visit = (path, body) =>
  visitor.evaluate(
    async ([p, b]) => {
      const res = await fetch(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    [path, body],
  );
assert.equal((await visit("/api/solve/jobs", { organizationId: schoolId, problem: {} })).status, 401);
const many = (n) => Array.from({ length: n }, (_, i) => ({ id: `x${i}` }));
const tooBig = await visit("/api/solve", { lessons: many(500), teachers: many(5), classes: many(5), rooms: many(5) });
assert.equal(tooBig.status, 403);
assert.match(tooBig.body.error, /te groot voor de demo/);

await browser.close();
console.log("Alle controles geslaagd.");
