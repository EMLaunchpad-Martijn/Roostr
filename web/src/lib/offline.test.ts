import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { OFFLINE_FILES_CACHE, OFFLINE_PAGE, OFFLINE_PAGES_CACHE, offlineFile } from "./offline";

test("alleen Mijn dag en Mijn week zijn offline te bekijken", () => {
  assert.ok(OFFLINE_PAGE.test("/scholen/abc/mijn-dag"));
  assert.ok(OFFLINE_PAGE.test("/scholen/abc/mijn-dag/week"));
  assert.ok(!OFFLINE_PAGE.test("/scholen/abc"));
  assert.ok(!OFFLINE_PAGE.test("/scholen/abc/vervangingen"));
  assert.ok(!OFFLINE_PAGE.test("/scholen/abc/mijn-dag/iets"));
});

test("alleen bestanden van Roostr zelf worden mee bewaard", () => {
  const origin = "https://roostr.example";
  assert.ok(offlineFile(`${origin}/_next/static/chunks/a.js`, origin));
  assert.ok(offlineFile(`${origin}/_next/image?url=%2Flogo.png&w=48&q=75`, origin));
  assert.ok(offlineFile(`${origin}/app-icon-192.png`, origin));
  assert.ok(!offlineFile(`${origin}/api/meldingen?school=x`, origin));
  assert.ok(!offlineFile("https://elders.example/_next/static/a.js", origin));
});

test("de service worker gebruikt dezelfde namen en dezelfde regel", () => {
  const worker = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
  assert.ok(worker.includes(`const PAGES = "${OFFLINE_PAGES_CACHE}";`));
  assert.ok(worker.includes(`const STATIC = "${OFFLINE_FILES_CACHE}";`));
  assert.ok(worker.includes(`const OFFLINE_PAGE = /${OFFLINE_PAGE.source}/;`), "zelfde regel voor de pagina's");
});
