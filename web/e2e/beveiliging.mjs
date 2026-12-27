// Controle van de beveiligingskoppen: elke pagina zegt nosniff en lekt geen geheime link via de Referer;
// alleen de schermen met een geheime link (scherm, digibord/deurbordje, rooster voor ouders) mogen in een iframe.
// Vereist een draaiende webapp (poort 3000).
//   node e2e/beveiliging.mjs
import assert from "node:assert/strict";

const base = process.env.BASE_URL ?? "http://localhost:3000";

async function headersOf(path) {
  const response = await fetch(`${base}${path}`, { redirect: "manual" });
  return response.headers;
}

for (const path of ["/", "/login", "/scholen", "/privacy", "/api/bereikbaar", "/wensen/onbekend"]) {
  const h = await headersOf(path);
  assert.equal(h.get("x-content-type-options"), "nosniff", path);
  assert.equal(h.get("referrer-policy"), "same-origin", path);
  assert.equal(h.get("x-frame-options"), "DENY", path);
  assert.match(h.get("content-security-policy") ?? "", /frame-ancestors 'none'/, path);
}
// De gezondheidscontrole voor de hostingdienst: antwoordt pas als ook de database antwoordt, en wordt nooit bewaard.
{
  const response = await fetch(`${base}/api/gezond`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(response.headers.get("cache-control"), "no-store");
}
for (const path of ["/scherm/onbekend", "/klas/onbekend", "/rooster/onbekend"]) {
  const h = await headersOf(path);
  assert.equal(h.get("referrer-policy"), "same-origin", path);
  assert.equal(h.get("x-frame-options"), null, `${path} mag in een iframe`);
  assert.match(h.get("content-security-policy") ?? "", /frame-ancestors \*/, path);
}
console.log("beveiliging: alles in orde");
