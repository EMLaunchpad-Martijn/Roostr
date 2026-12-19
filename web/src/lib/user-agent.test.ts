import assert from "node:assert/strict";
import { test } from "node:test";
import { describeDevice, lastSeenText } from "./user-agent";

test("describeDevice herkent de gewone browsers en toestellen", () => {
  assert.equal(
    describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"),
    "Chrome op Windows",
  );
  assert.equal(
    describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"),
    "Edge op Windows",
  );
  assert.equal(
    describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"),
    "Safari op iPhone",
  );
  assert.equal(describeDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0"), "Firefox op Mac");
  assert.equal(
    describeDevice("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36"),
    "Samsung Internet op Android",
  );
  assert.equal(describeDevice("Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"), "Chrome op Chromebook");
});

test("describeDevice zonder herkenbare browser", () => {
  assert.equal(describeDevice(null), "Onbekend toestel");
  assert.equal(describeDevice("curl/8.0"), "Onbekend toestel");
  assert.equal(describeDevice("iets op Linux"), "Een browser op Linux");
});

test("lastSeenText in gewone woorden", () => {
  const now = new Date("2026-12-19T10:00:00Z");
  assert.equal(lastSeenText(new Date("2026-12-19T09:59:30Z"), now), "net nog");
  assert.equal(lastSeenText(new Date("2026-12-19T09:45:00Z"), now), "15 minuten geleden");
  assert.equal(lastSeenText(new Date("2026-12-19T09:00:00Z"), now), "een uur geleden");
  assert.equal(lastSeenText(new Date("2026-12-19T05:00:00Z"), now), "5 uur geleden");
  assert.equal(lastSeenText(new Date("2026-12-18T08:00:00Z"), now), "gisteren");
  assert.equal(lastSeenText(new Date("2026-12-14T10:00:00Z"), now), "5 dagen geleden");
  assert.equal(lastSeenText(new Date("2026-11-01T10:00:00Z"), now), "op 1 november 2026");
});
