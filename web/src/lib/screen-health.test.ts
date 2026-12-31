import assert from "node:assert/strict";
import { test } from "node:test";
import { screenHealth } from "./screen-health";

const seenAt = Date.parse("2026-12-18T08:00:00Z");
const at = (minutes: number) => seenAt + minutes * 60_000;

test("een scherm meldt pas na drie keer de wachttijd dat het niet bij is", () => {
  assert.equal(screenHealth({ now: at(2), seenAt, seconds: 60, online: true, reloadedAt: 0 }).stale, false);
  const late = screenHealth({ now: at(3.5), seenAt, seconds: 60, online: true, reloadedAt: 0 });
  assert.equal(late.stale, true);
  assert.equal(late.since, "09:00", "Brusselse tijd");
  assert.equal(late.reload, false, "nog niet opnieuw laden");
});

test("opnieuw laden na vijf minuten, alleen met internet en niet vaker dan om de vijf minuten", () => {
  assert.equal(screenHealth({ now: at(6), seenAt, seconds: 60, online: true, reloadedAt: 0 }).reload, true);
  assert.equal(screenHealth({ now: at(6), seenAt, seconds: 60, online: false, reloadedAt: 0 }).reload, false);
  assert.equal(screenHealth({ now: at(8), seenAt, seconds: 60, online: true, reloadedAt: at(6) }).reload, false);
  assert.equal(screenHealth({ now: at(12), seenAt, seconds: 60, online: true, reloadedAt: at(6) }).reload, true);
});
