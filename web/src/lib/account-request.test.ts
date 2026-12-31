import assert from "node:assert/strict";
import { test } from "node:test";
import { invitationExpired } from "./account-request";

const now = new Date("2026-12-21T12:00:00Z");
const later = new Date("2026-12-23T12:00:00Z");
const earlier = new Date("2026-12-20T12:00:00Z");

test("een openstaande uitnodiging is niet verlopen", () => {
  assert.equal(invitationExpired("uitgenodigd", { status: "pending", expiresAt: later }, now), false);
});

test("over de vervaldatum, ingetrokken of verdwenen is verlopen", () => {
  assert.equal(invitationExpired("uitgenodigd", { status: "pending", expiresAt: earlier }, now), true);
  assert.equal(invitationExpired("uitgenodigd", { status: "canceled", expiresAt: later }, now), true);
  assert.equal(invitationExpired("uitgenodigd", { status: null, expiresAt: null }, now), true);
});

test("een aanvraag zonder uitnodiging verloopt niet", () => {
  assert.equal(invitationExpired("nieuw", { status: null, expiresAt: null }, now), false);
  assert.equal(invitationExpired("geweigerd", { status: null, expiresAt: null }, now), false);
});
