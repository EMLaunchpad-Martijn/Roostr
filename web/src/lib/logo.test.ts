import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { test } from "node:test";
import { fitLogo, LOGO_MAX_BYTES, logoUrl, parseLogo } from "./logo";

/** Een echte (lege) PNG van de gevraagde grootte. */
function png(width: number, height: number): string {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  const bytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

/** Het begin van een JPEG met een SOF0-blok: genoeg om de afmetingen te lezen. */
function jpeg(width: number, height: number): string {
  const app0 = [0xff, 0xe0, 0x00, 0x10, ...Buffer.from("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof = [0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const bytes = Buffer.from([0xff, 0xd8, ...app0, ...sof, 0xff, 0xd9]);
  return `data:image/jpeg;base64,${bytes.toString("base64")}`;
}

test("fitLogo verkleint binnen het kader en maakt nooit groter", () => {
  assert.deepEqual(fitLogo(960, 160), { width: 480, height: 80 });
  assert.deepEqual(fitLogo(200, 800), { width: 40, height: 160 });
  assert.deepEqual(fitLogo(100, 50), { width: 100, height: 50 });
  assert.deepEqual(fitLogo(0, 50), { width: 0, height: 0 });
});

test("parseLogo aanvaardt een PNG en een JPEG binnen de grenzen", () => {
  const p = parseLogo(png(300, 100));
  assert.ok(p.ok);
  assert.equal(p.value.mime, "image/png");
  assert.equal(p.value.width, 300);
  assert.equal(p.value.height, 100);
  const j = parseLogo(jpeg(480, 120));
  assert.ok(j.ok);
  assert.equal(j.value.mime, "image/jpeg");
  assert.deepEqual([j.value.width, j.value.height], [480, 120]);
  assert.equal(logoUrl(p.value), png(300, 100));
});

test("parseLogo weigert andere soorten, te grote beelden en kapotte bestanden", () => {
  assert.equal(parseLogo(42).ok, false);
  assert.equal(parseLogo("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=").ok, false);
  assert.equal(parseLogo("data:text/html;base64,PGI+").ok, false);
  const big = parseLogo(png(481, 100));
  assert.ok(!big.ok);
  assert.match(big.error, /480 bij 160/);
  assert.equal(parseLogo(png(100, 161)).ok, false);
  // Een JPEG-voorvoegsel met PNG-bytes, of rommel in plaats van base64.
  assert.equal(parseLogo(png(10, 10).replace("image/png", "image/jpeg")).ok, false);
  assert.equal(parseLogo("data:image/png;base64,@@@@").ok, false);
  assert.equal(parseLogo("data:image/png;base64," + Buffer.from("geen png hoor").toString("base64")).ok, false);
  const huge = parseLogo("data:image/png;base64," + "A".repeat(Math.ceil((LOGO_MAX_BYTES * 4) / 3) + 100));
  assert.ok(!huge.ok);
  assert.match(huge.error, /te groot/);
});
