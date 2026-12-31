import assert from "node:assert/strict";
import { test } from "node:test";
import { adminEmails, countPerWeek, isPlatformAdmin, sinceText, weekStart } from "./platform-admin";

test("alleen een bevestigd adres uit de lijst ziet het admin center", () => {
  const env = " Eigenaar@Voorbeeld.be, tweede@voorbeeld.be;;geen-adres ";
  assert.deepEqual(adminEmails(env), ["eigenaar@voorbeeld.be", "tweede@voorbeeld.be"]);
  assert.equal(isPlatformAdmin({ email: "eigenaar@voorbeeld.BE", emailVerified: true }, env), true);
  assert.equal(isPlatformAdmin({ email: "eigenaar@voorbeeld.be", emailVerified: false }, env), false, "niet bevestigd");
  assert.equal(isPlatformAdmin({ email: "iemand@voorbeeld.be", emailVerified: true }, env), false);
  assert.equal(isPlatformAdmin({ email: "eigenaar@voorbeeld.be", emailVerified: true }, undefined), false, "niets ingesteld");
  assert.equal(isPlatformAdmin({ email: "eigenaar@voorbeeld.be", emailVerified: true }, ""), false);
  assert.equal(isPlatformAdmin(null, env), false);
  // Zonder mail kan niemand een adres bevestigen: dan telt alleen de lijst.
  assert.equal(isPlatformAdmin({ email: "eigenaar@voorbeeld.be", emailVerified: false }, env, false), true);
  assert.equal(isPlatformAdmin({ email: "iemand@voorbeeld.be", emailVerified: false }, env, false), false);
});

test("aanmeldingen per week, de lopende week laatst", () => {
  const now = new Date(2026, 11, 31, 15); // donderdag
  assert.equal(weekStart(now).getDate(), 28); // maandag 28 december
  assert.equal(weekStart(new Date(2026, 11, 27)).getDate(), 21, "zondag hoort bij de week ervoor");
  const weeks = countPerWeek(
    [new Date(2026, 11, 28, 9), new Date(2026, 11, 31), new Date(2026, 11, 22), new Date(2026, 9, 1)],
    now,
    4,
  );
  assert.deepEqual(
    weeks.map((w) => w.count),
    [0, 0, 1, 2],
  );
  assert.equal(weeks[0].start.getDate(), 7);
});

test("laatste activiteit in woorden", () => {
  const now = new Date(2026, 11, 31, 10);
  assert.equal(sinceText(null, now), "nooit");
  assert.equal(sinceText(new Date(2026, 11, 31, 1), now), "vandaag");
  assert.equal(sinceText(new Date(2026, 11, 30, 23), now), "gisteren");
  assert.equal(sinceText(new Date(2026, 11, 20), now), "11 dagen geleden");
  assert.equal(sinceText(new Date(2026, 6, 1), now), "6 maanden geleden");
});
