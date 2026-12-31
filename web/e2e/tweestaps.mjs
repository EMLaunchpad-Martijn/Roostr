// Tweestapsverificatie: aanzetten op Mijn account met een code uit de app, aanmelden met een code en met een
// reservecode, en weer uitzetten. De code van de app rekent de test zelf uit (RFC 6238).
// Vereist een draaiende webapp (poort 3000) en database.
//   node e2e/tweestaps.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { axeViolations, freshTotpWindow, totpCode } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const person = { name: "Ria Roostermaker", email: `ria-2fa-${stamp}@example.com`, password: "geheim-wachtwoord-1" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
// Better Auth begrenst het aantal aanmeldingen per 10 seconden.
const pause = () => new Promise((r) => setTimeout(r, Number(process.env.E2E_SIGNIN_PAUSE_MS ?? 11_000)));

async function signIn(context) {
  const page = await context.newPage();
  await page.goto(`${base}/login?next=/account`);
  await page.getByLabel("E-mailadres").fill(person.email);
  await page.getByLabel("Wachtwoord").fill(person.password);
  await page.getByRole("button", { name: "Aanmelden" }).click();
  return page;
}

// 1. Account maken en naar Mijn account.
const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
const page = await context.newPage();
await page.goto(`${base}/login?mode=registreren&next=/account`);
await page.getByLabel("Naam").fill(person.name);
await page.getByLabel("E-mailadres").fill(person.email);
await page.getByLabel("Wachtwoord").fill(person.password);
await page.getByRole("button", { name: "Account maken" }).click();
await page.getByRole("heading", { name: "Tweestapsverificatie" }).waitFor();
assert.equal(await page.locator("[data-two-factor]").getAttribute("data-two-factor"), "uit");

// 1b. Ria maakt een lege school. Tweestapsverificatie verplicht maken kan pas als ze het zelf aan heeft.
await page.goto(`${base}/scholen`);
await page.getByLabel("Naam van de school").fill("Tweestapsschool");
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
const schoolId = new URL(page.url()).pathname.split("/").pop();
await page.goto(`${base}/scholen/${schoolId}/team`);
const setting = page.locator("[data-two-factor-setting]");
await setting.getByLabel("Verplicht voor iedereen behalve leerkrachten").check();
assert.match(await setting.locator("[data-two-factor-missing]").innerText(), /Nog niet aangezet: Ria Roostermaker \(Beheerder\)/);
await setting.getByRole("button", { name: "Tweestapsverificatie bewaren" }).click();
await setting.getByRole("alert").filter({ hasText: "Zet eerst zelf tweestapsverificatie aan" }).waitFor();
await page.goto(`${base}/account`);

// 2. Aanzetten: eerst een fout wachtwoord, dan het juiste; QR-code en sleutel verschijnen.
const section = page.locator("section", { has: page.getByRole("heading", { name: "Tweestapsverificatie" }) });
await section.getByLabel("Je wachtwoord").fill("fout-wachtwoord");
await section.getByRole("button", { name: "Tweestapsverificatie aanzetten" }).click();
await section.getByRole("alert").filter({ hasText: "Dat wachtwoord klopt niet." }).waitFor();
await section.getByLabel("Je wachtwoord").fill(person.password);
await section.getByRole("button", { name: "Tweestapsverificatie aanzetten" }).click();
await page.locator("[data-two-factor-qr]").waitFor();
assert.ok((await page.locator("[data-two-factor-qr] path").getAttribute("d")).length > 200, "de QR-code heeft vakjes");
const secret = (await page.locator("[data-two-factor-secret]").innerText()).replace(/\s/g, "");
assert.match(secret, /^[A-Z2-7]{16,}$/);
assert.deepEqual(await axeViolations(page), [], "QR-stap toegankelijk");
await shot(page, "1-scan");

// Een foute code wordt geweigerd, de juiste zet tweestapsverificatie aan en toont tien reservecodes.
await section.getByLabel("Code uit je app").fill("000000");
await section.getByRole("button", { name: "Code bevestigen" }).click();
await section.getByRole("alert").filter({ hasText: "Die code klopt niet" }).waitFor();
await freshTotpWindow();
await section.getByLabel("Code uit je app").fill(await totpCode(secret));
await section.getByRole("button", { name: "Code bevestigen" }).click();
await page.locator("[data-backup-codes]").waitFor();
const codes = await page.locator("[data-backup-codes] li").allInnerTexts();
assert.equal(codes.length, 10);
assert.match(await section.getByRole("status").innerText(), /Tweestapsverificatie staat aan/);
const download = page.waitForEvent("download");
await section.getByRole("link", { name: "Download als tekstbestand" }).click();
const file = await download;
assert.equal(file.suggestedFilename(), "roostr-reservecodes.txt");
await shot(page, "2-reservecodes");
await section.getByRole("button", { name: "Ik heb ze bewaard" }).click();
await page.locator('[data-two-factor="aan"]').waitFor();

// 2b. Nu kan Ria het verplicht maken voor iedereen behalve leerkrachten.
await page.goto(`${base}/scholen/${schoolId}/team`);
await setting.getByLabel("Verplicht voor iedereen behalve leerkrachten").check();
assert.equal(await setting.locator("[data-two-factor-missing]").getAttribute("data-two-factor-missing"), "0");
await setting.getByRole("button", { name: "Tweestapsverificatie bewaren" }).click();
await setting.getByRole("status").filter({ hasText: "Beheerders, roostermakers en directie moeten tweestapsverificatie aanzetten" }).waitFor();
assert.deepEqual(await axeViolations(page), [], "instelling bij Team toegankelijk");
await shot(page, "2b-verplicht");
await context.close();

// 3. Aanmelden vraagt nu een code; een foute code wordt geweigerd, de juiste laat je binnen.
await pause();
const second = await browser.newContext();
const login = await signIn(second);
await login.locator("[data-second-step]").waitFor();
assert.deepEqual(await axeViolations(login), [], "tweede stap toegankelijk");
await shot(login, "3-tweede-stap");
await login.getByLabel("Code uit je app").fill("123456");
await login.getByRole("button", { name: "Verder" }).click();
await login.getByRole("alert").filter({ hasText: "Die code klopt niet" }).waitFor();
// Zonder code geen toegang: wie rechtstreeks naar Mijn account gaat, komt op de aanmeldpagina.
const peek = await second.newPage();
await peek.goto(`${base}/account`);
await peek.waitForURL(/\/login/);
await peek.close();
await freshTotpWindow();
await login.getByLabel("Code uit je app").fill(await totpCode(secret));
await login.getByRole("button", { name: "Verder" }).click();
await login.waitForURL((url) => url.pathname === "/account");
await login.locator('[data-two-factor="aan"]').waitFor();
// Deze aanmelding blijft open: in stap 4b meldt Ria ze af vanop een ander toestel.

// 4. Met een reservecode lukt het ook.
await pause();
const third = await browser.newContext();
const withBackup = await signIn(third);
await withBackup.getByRole("button", { name: "Telefoon niet bij? Gebruik een reservecode" }).click();
await withBackup.getByLabel("Reservecode").fill(codes[0]);
await withBackup.getByRole("button", { name: "Verder" }).click();
await withBackup.waitForURL((url) => url.pathname === "/account");

// 4b. Waar je aangemeld bent: dit toestel en de vorige aanmeldingen; die andere meldt Ria af.
const devices = withBackup.locator("[data-devices]");
await devices.waitFor();
assert.equal(await devices.locator('[data-device="dit"]').count(), 1);
assert.match(await devices.locator('[data-device="dit"]').innerText(), /Chrome op Linux\s*Dit toestel/);
const others = await devices.locator('[data-device="ander"]').count();
assert.ok(others >= 1, "de eerdere aanmeldingen staan erbij");
assert.deepEqual(await axeViolations(withBackup), [], "toestellen toegankelijk");
await shot(withBackup, "4b-toestellen");
await devices.locator('[data-device="ander"]').first().getByRole("button", { name: /^Afmelden/ }).click();
await withBackup.getByRole("status").filter({ hasText: /^(Dat toestel is afgemeld\.|Op alle andere toestellen ben je afgemeld\.)$/ }).waitFor();
await withBackup.waitForFunction((n) => document.querySelectorAll('[data-device="ander"]').length === n, others - 1);
if (others - 1 > 1) {
  // Nog meer dan één ander toestel: alles in één keer.
  await withBackup.getByRole("button", { name: "Overal anders afmelden" }).click();
  await withBackup.getByRole("status").filter({ hasText: "Op alle andere toestellen ben je afgemeld." }).waitFor();
} else if (others - 1 === 1) {
  assert.equal(await withBackup.getByRole("button", { name: "Overal anders afmelden" }).count(), 0, "bij één ander toestel volstaat Afmelden");
  await devices.locator('[data-device="ander"]').getByRole("button", { name: /^Afmelden/ }).click();
}
await withBackup.waitForFunction(() => document.querySelectorAll('[data-device="ander"]').length === 0);
// Het andere toestel is echt afgemeld.
const gone = await second.newPage();
await gone.goto(`${base}/account`);
await gone.waitForURL(/\/login/);
await second.close();

// 5. Nieuwe reservecodes maken en daarna uitzetten.
const own = withBackup.locator("section", { has: withBackup.getByRole("heading", { name: "Tweestapsverificatie" }) });
await own.getByLabel("Je wachtwoord").fill(person.password);
await own.getByRole("button", { name: "Nieuwe reservecodes maken" }).click();
await withBackup.locator("[data-backup-codes]").waitFor();
const fresh = await withBackup.locator("[data-backup-codes] li").allInnerTexts();
assert.equal(fresh.length, 10);
assert.ok(!fresh.includes(codes[1]), "nieuwe codes vervangen de oude");
await own.getByRole("button", { name: "Ik heb ze bewaard" }).click();
await own.getByLabel("Je wachtwoord").fill(person.password);
await own.getByRole("button", { name: "Tweestapsverificatie uitzetten" }).click();
await withBackup.locator('[data-two-factor="uit"]').waitFor();

// 5b. Zonder tweestapsverificatie stuurt de school Ria eerst naar Mijn account, met uitleg.
await withBackup.goto(`${base}/scholen/${schoolId}`);
await withBackup.waitForURL((url) => url.pathname === "/account" && url.searchParams.get("tweestaps") === schoolId);
assert.match(await withBackup.locator('[data-two-factor-required="nodig"]').innerText(), /Tweestapsschool vraagt tweestapsverificatie voor jouw rol/);
await shot(withBackup, "5b-gevraagd");
// Ook een pagina dieper in de school.
await withBackup.goto(`${base}/scholen/${schoolId}/vervangingen`);
await withBackup.waitForURL((url) => url.pathname === "/account");
await third.close();

// 6. Na het uitzetten vraagt aanmelden geen code meer.
await pause();
const fourth = await browser.newContext();
const plain = await signIn(fourth);
await plain.waitForURL((url) => url.pathname === "/account");
assert.equal(await plain.locator("[data-second-step]").count(), 0);
await fourth.close();

await browser.close();
console.log("Tweestapsverificatie: aanzetten met een code, verplicht voor de school, aanmelden met een code en een reservecode, nieuwe codes, uitzetten.");
