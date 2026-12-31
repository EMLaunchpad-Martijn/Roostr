// Draait alle browsertests na elkaar, lokaal en in CI.
//   npm run build && npm run e2e            alle tests
//   npm run e2e -- plannen excel            alleen deze
//
// Vooraf nodig: een database met migraties (npm run db:migrate), de rekendienst op
// SOLVER_URL (standaard http://localhost:8000), een build (npm run build) en Playwright
// met Chromium (npm install --no-save playwright && npx playwright install chromium).
//
// Het script start zelf twee keer de webapp: op poort 3000 met de nagebootste Claude API
// (voor de assistent) en op poort 3001 met de nagebootste mailserver. Draait er al iets
// op zo'n poort, dan wordt dat gebruikt en moet je het zelf zo gestart hebben.
// Logboeken en screenshots komen in E2E_OUT (standaard e2e-resultaat).
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.resolve(webDir, process.env.E2E_OUT ?? "e2e-resultaat");
const solverUrl = process.env.SOLVER_URL ?? "http://localhost:8000";

const MAIN = "http://localhost:3000";
const MAIL = "http://localhost:3001";

const servers = [
  {
    name: "web",
    url: MAIN,
    port: 3000,
    // ROOSTR_BACKUP_REMINDER_DAYS zoals op de gratis server: een beheerder wordt aan een back-up herinnerd (e2e/backup.mjs).
    env: { BETTER_AUTH_URL: MAIN, ANTHROPIC_BASE_URL: "http://127.0.0.1:8790", ANTHROPIC_API_KEY: "test", ROOSTR_AI_ASSISTANT: "aan", ROOSTR_ADMIN_EMAILS: "admin-e2e@example.com", ROOSTR_BACKUP_REMINDER_DAYS: "7" },
  },
  {
    name: "web-mail",
    url: MAIL,
    port: 3001,
    env: {
      BETTER_AUTH_URL: MAIL,
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: "2525",
      SMTP_FROM: "Roostr <roostr@example.com>",
      // Pushberichten naar een nagebootste pushdienst op 127.0.0.1 (e2e/push-stub.mjs).
      ROOSTR_PUSH_ALLOW_LOCAL: "1",
      // Hier staat de assistent uit, zoals online tot het abonnement er is (e2e/email.mjs kijkt naar "Binnenkort").
      ANTHROPIC_API_KEY: "",
    },
  },
];

const tests = [
  { name: "accounts", base: MAIN },
  { name: "beheer", base: MAIN },
  { name: "gegevens", base: MAIN },
  { name: "gids", base: MAIN },
  { name: "vanafnul", base: MAIN },
  { name: "buso", base: MAIN },
  { name: "plannen", base: MAIN },
  { name: "abweken", base: MAIN },
  { name: "vakanties", base: MAIN },
  { name: "campussen", base: MAIN },
  { name: "plattegrond", base: MAIN },
  { name: "blokken", base: MAIN },
  { name: "voorkeuren", base: MAIN },
  { name: "botsing", base: MAIN },
  { name: "varianten", base: MAIN },
  { name: "excel", base: MAIN },
  { name: "overstap", base: MAIN },
  { name: "berekenen", base: MAIN },
  { name: "telefoon", base: MAIN },
  { name: "leerkracht", base: MAIN },
  { name: "vervangingen", base: MAIN },
  { name: "toezichten", base: MAIN },
  { name: "opvang", base: MAIN },
  { name: "begeleiding", base: MAIN },
  { name: "keuzevakken", base: MAIN },
  { name: "overleg", base: MAIN },
  { name: "lokalen", base: MAIN },
  { name: "mijndag", base: MAIN },
  { name: "ruilen", base: MAIN },
  { name: "toetsen", base: MAIN },
  { name: "dagplanning", base: MAIN },
  { name: "delen", base: MAIN },
  { name: "klassenraden", base: MAIN },
  { name: "oudercontact", base: MAIN },
  { name: "examens", base: MAIN },
  { name: "kalender", base: MAIN },
  { name: "goedkeuring", base: MAIN },
  { name: "samen", base: MAIN },
  { name: "toegankelijkheid", base: MAIN },
  { name: "toetsenbord", base: MAIN },
  { name: "offline", base: MAIN },
  { name: "backup", base: MAIN },
  { name: "beveiliging", base: MAIN },
  { name: "tweestaps", base: MAIN },
  { name: "stages", base: MAIN },
  { name: "assistent", base: MAIN },
  { name: "admin", base: MAIN },
  { name: "email", base: MAIL },
];

// Aanmelden is begrensd (een paar accounts per tien seconden per adres). Elke test maakt
// nieuwe accounts, dus wachten we even tussen twee tests in plaats van de grens uit te zetten.
const PAUSE_MS = Number(process.env.E2E_PAUSE_MS ?? 12_000);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function reachable(url) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(3000), redirect: "manual" });
    return true;
  } catch {
    return false;
  }
}

async function waitFor(url, what, seconds = 60) {
  for (let i = 0; i < seconds * 2; i++) {
    if (await reachable(url)) return;
    await sleep(500);
  }
  throw new Error(`${what} antwoordt niet op ${url} na ${seconds} seconden.`);
}

// Elk proces krijgt een eigen groep, zodat stoppen ook de processen meeneemt die het zelf startte.
function run(command, args, { env, logFile, echo }) {
  const child = spawn(command, args, {
    cwd: webDir,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  const log = createWriteStream(logFile);
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => {
      log.write(chunk);
      if (echo) process.stdout.write(chunk);
    });
  }
  const done = new Promise((resolve) => child.on("close", (code) => log.end(() => resolve(code ?? 1))));
  return { child, done };
}

async function tail(file, lines = 40) {
  try {
    return (await readFile(file, "utf8")).trimEnd().split("\n").slice(-lines).join("\n");
  } catch {
    return "(geen logboek)";
  }
}

const wanted = process.argv.slice(2);
const unknown = wanted.filter((name) => !tests.some((t) => t.name === name));
if (unknown.length) {
  console.error(`Onbekende test: ${unknown.join(", ")}. Kies uit: ${tests.map((t) => t.name).join(", ")}.`);
  process.exit(2);
}
const selected = wanted.length ? tests.filter((t) => wanted.includes(t.name)) : tests;

await mkdir(outDir, { recursive: true });

if (!(await reachable(`${solverUrl}/health`))) {
  console.error(`De rekendienst antwoordt niet op ${solverUrl}. Start hem met "uvicorn roostr_solver.api:app" in de map solver.`);
  process.exit(2);
}

const started = [];
const stopServers = () => {
  for (const { child } of started) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      // Was al gestopt.
    }
  }
};
process.on("SIGINT", () => {
  stopServers();
  process.exit(130);
});

let failed = [];
try {
  for (const server of servers) {
    if (!selected.some((t) => t.base === server.url)) continue;
    if (await reachable(server.url)) {
      console.log(`Op poort ${server.port} draait al een webapp; die wordt gebruikt.`);
      continue;
    }
    const logFile = path.join(outDir, `${server.name}.log`);
    const proc = run(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(server.port)], {
      env: server.env,
      logFile,
    });
    started.push({ ...proc, server, logFile });
    await waitFor(`${server.url}/login`, `De webapp op poort ${server.port}`);
    console.log(`Webapp gestart op poort ${server.port}.`);
  }

  for (const [index, test] of selected.entries()) {
    if (index > 0) await sleep(PAUSE_MS);
    const shots = path.join(outDir, test.name);
    await mkdir(shots, { recursive: true });
    const begin = Date.now();
    console.log(`\n▶ ${test.name}`);
    const { done } = run("node", [`e2e/${test.name}.mjs`, shots], {
      env: { BASE_URL: test.base },
      logFile: path.join(outDir, `${test.name}.log`),
      echo: true,
    });
    const code = await done;
    const seconds = Math.round((Date.now() - begin) / 1000);
    if (code === 0) console.log(`✓ ${test.name} (${seconds} s)`);
    else {
      console.log(`✗ ${test.name} is mislukt (${seconds} s)`);
      failed.push(test.name);
    }
  }
} catch (error) {
  console.error(error.message);
  failed.push("opstarten");
} finally {
  stopServers();
  await Promise.all(started.map((s) => s.done));
}

if (failed.length) {
  for (const { server, logFile } of started) {
    console.log(`\nLaatste regels van ${server.name}.log:\n${await tail(logFile)}`);
  }
  console.error(`\nMislukt: ${failed.join(", ")}. Logboeken en screenshots staan in ${outDir}.`);
  process.exit(1);
}
console.log(`\nAlle ${selected.length} browsertests geslaagd.`);
