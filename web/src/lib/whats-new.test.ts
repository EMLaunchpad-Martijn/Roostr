import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { latestNews, whatsNew } from "./whats-new";

test("elke nieuwe functie heeft een datum, een korte tekst en een pagina die bestaat", () => {
  for (const item of whatsNew) {
    assert.match(item.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(item.text.length <= 200, `${item.title}: kort houden`);
    if (item.path) assert.ok(existsSync(path.join("src/app/scholen/[id]", item.path, "page.tsx")), `${item.title}: geen pagina ${item.path}`);
  }
});

test("het nieuwste eerst, en niet meer dan gevraagd", () => {
  const items = [
    { date: "2026-12-01", title: "oud", text: "", path: null },
    { date: "2026-12-18", title: "nieuw", text: "", path: null },
  ];
  assert.deepEqual(latestNews(items).map((i) => i.title), ["nieuw", "oud"]);
  assert.equal(latestNews(whatsNew, 3).length, 3);
});
