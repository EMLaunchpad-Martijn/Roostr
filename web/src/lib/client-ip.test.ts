import assert from "node:assert/strict";
import { test } from "node:test";
import { clientIpFrom } from "./client-ip";

test("het adres van de bezoeker staat voor de proxy van de hosting", () => {
  assert.equal(clientIpFrom("203.0.113.7, 10.0.0.1", 1), "203.0.113.7");
  // Wat de bezoeker zelf vooraan zet, telt niet.
  assert.equal(clientIpFrom("1.2.3.4, 203.0.113.7, 10.0.0.1", 1), "203.0.113.7");
  assert.equal(clientIpFrom("203.0.113.7", 1), "203.0.113.7", "één adres: dat is de bezoeker");
  assert.equal(clientIpFrom("203.0.113.7, 10.0.0.1", 0), "10.0.0.1");
  assert.equal(clientIpFrom("2001:db8::1, 10.0.0.1", 1), "2001:db8::1");
  assert.equal(clientIpFrom(null, 1), null);
  assert.equal(clientIpFrom(" , ", 1), null);
  assert.equal(clientIpFrom("<script>, 10.0.0.1", 1), null);
});
