import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { helpGroups, helpTopics, matchesHelp } from "./help";

test("elk onderwerp van de hulp hoort bij een thema en verwijst naar een pagina die bestaat", () => {
  const ids = new Set<string>();
  for (const t of helpTopics) {
    assert.ok(!ids.has(t.id), `dubbel onderwerp ${t.id}`);
    ids.add(t.id);
    assert.ok((helpGroups as readonly string[]).includes(t.group), `${t.id}: onbekend thema ${t.group}`);
    assert.ok(t.steps.length > 0);
    if (t.path) assert.ok(existsSync(path.join("src/app/scholen/[id]", t.path, "page.tsx")), `${t.id}: geen pagina ${t.path}`);
  }
  for (const g of helpGroups) assert.ok(helpTopics.some((t) => t.group === g), `thema ${g} is leeg`);
});

test("zoeken in de hulp negeert hoofdletters en accenten en vraagt alle woorden", () => {
  const find = (q: string) => helpTopics.filter((t) => matchesHelp(t, q)).map((t) => t.id);
  assert.ok(find("VERVANGER").includes("vervangingen"));
  assert.ok(find("kopieer").includes("vanaf-nul"));
  assert.ok(find("stage").includes("stage"));
  assert.deepEqual(find("stage digibord zwemmen untis"), []);
  assert.equal(find("").length, helpTopics.length);
});
