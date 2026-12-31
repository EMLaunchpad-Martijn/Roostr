import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanPushSubscription, pushEndpointAllowed, pushGone, pushPayload } from "./push";

const keys = { p256dh: "B".repeat(87), auth: "A".repeat(22) };

test("pushberichten gaan alleen naar de pushdiensten van de browsers", () => {
  assert.equal(pushEndpointAllowed("https://fcm.googleapis.com/fcm/send/abc"), true);
  assert.equal(pushEndpointAllowed("https://updates.push.services.mozilla.com/wpush/v2/abc"), true);
  assert.equal(pushEndpointAllowed("https://web.push.apple.com/QK2x"), true);
  assert.equal(pushEndpointAllowed("https://wns2-db5p.notify.windows.com/w/?token=x"), true);
  assert.equal(pushEndpointAllowed("https://evil.example/fcm.googleapis.com"), false);
  assert.equal(pushEndpointAllowed("https://fcm.googleapis.com.evil.example/x"), false);
  assert.equal(pushEndpointAllowed("http://fcm.googleapis.com/x"), false, "alleen https");
  assert.equal(pushEndpointAllowed("https://user:pw@fcm.googleapis.com/x"), false);
  assert.equal(pushEndpointAllowed("https://fcm.googleapis.com:8443/x"), false);
  assert.equal(pushEndpointAllowed("http://127.0.0.1:2626/push"), false, "een lokaal adres alleen in de tests");
  assert.equal(pushEndpointAllowed("http://127.0.0.1:2626/push", true), true);
  assert.equal(pushEndpointAllowed("http://localhost:2626/push", true), false);
  assert.equal(pushEndpointAllowed("geen adres"), false);
});

test("het abonnement van de browser wordt nagekeken", () => {
  const ok = cleanPushSubscription({ endpoint: " https://fcm.googleapis.com/fcm/send/abc ", keys, expirationTime: null });
  assert.deepEqual(ok, { ok: true, value: { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys } });
  assert.equal(cleanPushSubscription({ endpoint: "https://evil.example/x", keys }).ok, false);
  assert.equal(cleanPushSubscription({ endpoint: "https://fcm.googleapis.com/x", keys: { ...keys, p256dh: "kort" } }).ok, false);
  assert.equal(cleanPushSubscription({ endpoint: "https://fcm.googleapis.com/x", keys: { ...keys, auth: "<script>" } }).ok, false);
  assert.equal(cleanPushSubscription(null).ok, false);
});

test("het bericht noemt de school en houdt de link van de melding", () => {
  assert.deepEqual(pushPayload({ schoolName: "De Linde", text: "Je vervangt op maandag.", href: "/scholen/x/mijn-dag?datum=2027-03-01" }), {
    title: "Roostr · De Linde",
    body: "Je vervangt op maandag.",
    url: "/scholen/x/mijn-dag?datum=2027-03-01",
    tag: "/scholen/x/mijn-dag?datum=2027-03-01",
  });
  assert.equal(pushGone(410), true);
  assert.equal(pushGone(404), true);
  assert.equal(pushGone(429), false);
});
