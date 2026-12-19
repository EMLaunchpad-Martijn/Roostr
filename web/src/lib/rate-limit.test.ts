import assert from "node:assert/strict";
import { test } from "node:test";
import { fixedWindowLimiter } from "./rate-limit";

const rule = { window: 60, max: 30 };

test("het venster begint opnieuw na een minuut, ook als er intussen elke paar seconden iemand aanmeldt", async () => {
  let now = 0;
  const limiter = fixedWindowLimiter(() => now);
  // Elke 2 seconden een aanmelding: 30 in de eerste minuut lukken.
  for (let i = 0; i < 30; i++) {
    assert.equal((await limiter.consume("school", rule)).allowed, true, `aanmelding ${i + 1}`);
    now += 1900;
  }
  // De 31ste binnen dezelfde minuut niet, met de wachttijd tot het venster om is.
  const refused = await limiter.consume("school", rule);
  assert.equal(refused.allowed, false);
  assert.equal(refused.retryAfter, 3);
  // Na de minuut lukt het weer, ook al was er geen stille periode.
  now = 60_000;
  assert.equal((await limiter.consume("school", rule)).allowed, true);
});

test("elk adres (en elk pad) heeft een eigen teller", async () => {
  const limiter = fixedWindowLimiter(() => 0);
  for (let i = 0; i < 3; i++) await limiter.consume("a", { window: 10, max: 3 });
  assert.equal((await limiter.consume("a", { window: 10, max: 3 })).allowed, false);
  assert.equal((await limiter.consume("b", { window: 10, max: 3 })).allowed, true);
});
