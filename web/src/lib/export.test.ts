import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "./fixtures/solver-parity.json";
import { fileSlug, rosterCsv } from "./export";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

const { school, placements } = (cases as unknown as { school: SchoolData; placements: Placement[] }[])[0];

test("het rooster wordt een CSV die Excel kan openen", () => {
  const csv = rosterCsv(school, placements);
  assert.ok(csv.startsWith("\uFEFFDag;Lesuur;Tijd;Vak;Klas;Leerkracht;Lokaal\r\n"));
  const lines = csv.trimEnd().split("\r\n");
  assert.equal(lines.length, placements.length + 1);
  assert.match(lines[1], /^Maandag;1;8\.25;/);
  // Een cluster van twee klassen staat als "1A + 1B" in één cel.
  assert.ok(lines.some((l) => l.includes(";Latijn;1A + 1B;")));
});

test("waarden met een puntkomma of aanhalingsteken worden netjes ingepakt", () => {
  const odd: SchoolData = {
    ...school,
    lessons: school.lessons.map((l, i) => (i === 0 ? { ...l, subject: 'Frans; "extra"' } : l)),
  };
  const csv = rosterCsv(odd, placements);
  assert.ok(csv.includes('"Frans; ""extra"""'));
});

test("bestandsnaam zonder vreemde tekens", () => {
  assert.equal(fileSlug("Demoschool De Linde – 1ste graad"), "demoschool-de-linde-1ste-graad");
  assert.equal(fileSlug("École Sint-Jozef"), "ecole-sint-jozef");
  assert.equal(fileSlug("  "), "rooster");
});
