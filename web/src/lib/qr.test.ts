import assert from "node:assert/strict";
import { test } from "node:test";
import { qrCode } from "./qr";

test("een wenslink past in een QR-code met alleen rechthoeken per rij", () => {
  const url = "https://roostr.example/wensen/abcdefghijklmnopqrstuvwxyz012345";
  const qr = qrCode(url);
  // Versie 4 (33 vakjes) of kleiner, plus 2 vakjes rand aan elke kant.
  assert.ok(qr.size >= 25 && qr.size <= 37, `onverwachte grootte ${qr.size}`);
  assert.match(qr.path, /^(M\d+ \d+h\d+v1h-\d+z)+$/);
  // Dezelfde tekst geeft dezelfde code.
  assert.equal(qrCode(url).path, qr.path);
});
