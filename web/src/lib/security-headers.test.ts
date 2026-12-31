import assert from "node:assert/strict";
import { test } from "node:test";
import { securityHeaders } from "./security-headers";

// Zoals Next de bronnen leest (path-to-regexp): hier nagebootst met een gewone RegExp voor de regel met uitzondering.
test("geheime schermen mogen in een iframe, de rest niet", () => {
  const rules = securityHeaders(true);
  const deny = rules.find((r) => r.headers.some((h) => h.key === "X-Frame-Options"));
  assert.ok(deny);
  const inner = /^\/:path\((.*)\)$/.exec(deny.source)?.[1];
  assert.ok(inner, deny.source);
  const matches = (path: string) => new RegExp(`^/${inner}$`, "i").test(path);
  assert.ok(matches("/"));
  assert.ok(matches("/scholen/abc/team"));
  assert.ok(matches("/api/back-up"));
  assert.ok(matches("/schermen-uitleg"), "alleen /scherm/ zelf is uitgezonderd");
  assert.ok(!matches("/scherm/geheim"));
  assert.ok(!matches("/klas/geheim"));
  assert.ok(!matches("/rooster/geheim"));
  const all = rules.find((r) => r.source === "/:path*");
  assert.ok(all?.headers.some((h) => h.key === "Referrer-Policy" && h.value === "same-origin"));
  assert.ok(all?.headers.some((h) => h.key === "Strict-Transport-Security"));
  assert.ok(!securityHeaders(false)[0].headers.some((h) => h.key === "Strict-Transport-Security"), "lokaal (http) geen HSTS");
});
