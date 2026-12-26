import assert from "node:assert/strict";
import { test } from "node:test";
import { backupCodesText, cleanCode, cleanPolicy, groupSecret, looksLikeAppCode, policyText, qrPath, totpSecretOf, twoFactorRequiredFor } from "./two-factor";

test("totpSecretOf haalt het geheim uit een otpauth-link", () => {
  assert.equal(totpSecretOf("otpauth://totp/Roostr:an%40school.be?secret=jbswy3dpehpk3pxp&issuer=Roostr&digits=6&period=30"), "JBSWY3DPEHPK3PXP");
  assert.equal(totpSecretOf("otpauth://totp/Roostr?secret=JBSWY3DP%3D%3D"), "JBSWY3DP");
});

test("totpSecretOf weigert andere links en ongeldige geheimen", () => {
  assert.equal(totpSecretOf("https://roostr.be/?secret=JBSWY3DP"), null);
  assert.equal(totpSecretOf("otpauth://totp/Roostr?issuer=Roostr"), null);
  assert.equal(totpSecretOf("otpauth://totp/Roostr?secret=niet-base32!"), null);
  assert.equal(totpSecretOf("geen link"), null);
});

test("groupSecret zet het geheim in groepjes van vier", () => {
  assert.equal(groupSecret("JBSWY3DPEHPK3PXP"), "JBSW Y3DP EHPK 3PXP");
  assert.equal(groupSecret("ABCDEF"), "ABCD EF");
  assert.equal(groupSecret(""), "");
});

test("cleanCode en looksLikeAppCode aanvaarden spaties en streepjes", () => {
  assert.equal(cleanCode(" 123 456 "), "123456");
  assert.equal(cleanCode("abcde-12345"), "abcde12345");
  assert.ok(looksLikeAppCode("123 456"));
  assert.ok(!looksLikeAppCode("12345"));
  assert.ok(!looksLikeAppCode("abcde12345"));
});

test("backupCodesText zet elke code op een eigen regel", () => {
  const text = backupCodesText(["aaaaa-bbbbb", "ccccc-ddddd"], "an@school.be", "19/12/2026");
  const lines = text.split("\r\n");
  assert.equal(lines[0], "Reservecodes voor Roostr");
  assert.ok(lines.includes("Account: an@school.be"));
  assert.ok(lines.includes("aaaaa-bbbbb"));
  assert.ok(lines.includes("ccccc-ddddd"));
  assert.match(text, /werkt één keer/);
});

test("qrPath maakt één rechthoek per reeks donkere vakjes", () => {
  assert.equal(
    qrPath([
      [true, true, false, true],
      [false, false, false, false],
      [true, true, true, true],
    ]),
    "M0 0h2v1h-2zM3 0h1v1h-1zM0 2h4v1h-4z",
  );
  assert.equal(qrPath([[false]]), "");
});

test("twoFactorRequiredFor: leerkrachten alleen als het voor iedereen verplicht is", () => {
  for (const role of ["beheerder", "roostermaker", "directie"]) {
    assert.ok(twoFactorRequiredFor("beheer", role), role);
    assert.ok(twoFactorRequiredFor("iedereen", role), role);
    assert.ok(!twoFactorRequiredFor("geen", role), role);
  }
  assert.ok(!twoFactorRequiredFor("beheer", "leerkracht"));
  assert.ok(twoFactorRequiredFor("iedereen", "leerkracht"));
  assert.ok(!twoFactorRequiredFor("beheer", null));
});

test("cleanPolicy kent alleen de drie keuzes", () => {
  assert.equal(cleanPolicy("beheer"), "beheer");
  assert.equal(cleanPolicy("iedereen"), "iedereen");
  assert.equal(cleanPolicy("alles"), "geen");
  assert.equal(cleanPolicy(undefined), "geen");
  assert.match(policyText("beheer"), /leerkrachten mogen/);
});
