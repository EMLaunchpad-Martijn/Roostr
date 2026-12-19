// Een oud Excel-bestand (.xls, Excel 97 tot 2003) lezen zonder extra bibliotheek. Zo'n bestand is een
// "compound file" (een klein bestandssysteem met sectoren) met daarin een stroom "Workbook" in het BIFF8-formaat:
// een reeks records met de tabbladen, de gedeelde teksten en de cellen. We lezen alleen wat Roostr nodig heeft:
// de waarde van elke cel (tekst, getal, datum, ja/nee), geen opmaak of formules.
// Bronnen: [MS-CFB] (compound file) en [MS-XLS] (BIFF8) van Microsoft.

export class XlsError extends Error {}

export type XlsSheet = { sheet: string; data: unknown[][] };

const FREE = 0xffffffff;
const END = 0xfffffffe;
const MAX_CHAIN = 1 << 20;

// ── Compound file ───────────────────────────────────────────────────────────

type Entry = { name: string; type: number; start: number; size: number };

function readCompound(bytes: Uint8Array): Map<string, Uint8Array> {
  if (bytes.length < 512) throw new XlsError("Het bestand is te kort.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (o: number) => view.getUint32(o, true);
  const sectorSize = 1 << view.getUint16(0x1e, true);
  const miniSize = 1 << view.getUint16(0x20, true);
  if (sectorSize !== 512 && sectorSize !== 4096) throw new XlsError("Onbekende sectorgrootte.");
  const sectorAt = (n: number) => {
    const start = (n + 1) * sectorSize;
    if (start >= bytes.length) throw new XlsError("Een sector ligt buiten het bestand.");
    return start;
  };

  // De lijst van FAT-sectoren: 109 in de kop, de rest in een keten van DIFAT-sectoren.
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) {
    const s = u32(0x4c + i * 4);
    if (s !== FREE && s !== END) fatSectors.push(s);
  }
  let difat = u32(0x44);
  for (let guard = 0; difat !== END && difat !== FREE && guard < MAX_CHAIN; guard++) {
    const at = sectorAt(difat);
    const per = sectorSize / 4 - 1;
    for (let i = 0; i < per; i++) {
      const s = u32(at + i * 4);
      if (s !== FREE && s !== END) fatSectors.push(s);
    }
    difat = u32(at + per * 4);
  }
  const fat: number[] = [];
  for (const s of fatSectors) {
    const at = sectorAt(s);
    for (let i = 0; i < sectorSize / 4; i++) fat.push(u32(at + i * 4));
  }

  const chain = (start: number): number[] => {
    const out: number[] = [];
    for (let s = start; s !== END && s !== FREE; s = fat[s]) {
      if (s >= fat.length || out.length > MAX_CHAIN) throw new XlsError("Een keten van sectoren klopt niet.");
      out.push(s);
    }
    return out;
  };
  const readChain = (start: number, size: number): Uint8Array => {
    const out = new Uint8Array(size);
    let pos = 0;
    for (const s of chain(start)) {
      if (pos >= size) break;
      const at = sectorAt(s);
      const part = bytes.subarray(at, Math.min(at + sectorSize, bytes.length, at + size - pos));
      out.set(part, pos);
      pos += part.length;
    }
    return out;
  };

  // De map: elk item is 128 bytes.
  const dirSectors = chain(u32(0x30));
  const dir = new Uint8Array(dirSectors.length * sectorSize);
  dirSectors.forEach((s, i) => dir.set(bytes.subarray(sectorAt(s), sectorAt(s) + sectorSize), i * sectorSize));
  const dview = new DataView(dir.buffer);
  const entries: Entry[] = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const len = Math.min(64, dview.getUint16(o + 0x40, true));
    let name = "";
    for (let i = 0; i + 2 < len; i += 2) name += String.fromCharCode(dview.getUint16(o + i, true));
    entries.push({ name, type: dir[o + 0x42], start: dview.getUint32(o + 0x74, true), size: dview.getUint32(o + 0x78, true) });
  }
  const root = entries[0];
  if (!root || root.type !== 5) throw new XlsError("Het bestand heeft geen geldige inhoudstafel.");

  // Kleine stromen (onder de grens, meestal 4096 bytes) staan in de ministroom, in blokjes van 64 bytes.
  const cutoff = u32(0x38);
  const miniStream = root.start === END ? new Uint8Array(0) : readChain(root.start, root.size);
  let miniFat: number[] | null = null;
  const readMini = (start: number, size: number): Uint8Array => {
    if (!miniFat) {
      const raw = readChain(u32(0x3c), u32(0x40) * sectorSize);
      const mv = new DataView(raw.buffer);
      miniFat = Array.from({ length: raw.length / 4 }, (_, i) => mv.getUint32(i * 4, true));
    }
    const out = new Uint8Array(size);
    let pos = 0;
    for (let s = start, guard = 0; s !== END && s !== FREE && pos < size; s = miniFat[s], guard++) {
      if (s >= miniFat.length || guard > MAX_CHAIN) throw new XlsError("Een keten van ministromen klopt niet.");
      const part = miniStream.subarray(s * miniSize, Math.min(s * miniSize + miniSize, s * miniSize + size - pos));
      out.set(part, pos);
      pos += part.length;
    }
    return out;
  };

  const out = new Map<string, Uint8Array>();
  for (const e of entries) {
    if (e.type !== 2) continue;
    out.set(e.name, e.size < cutoff ? readMini(e.start, e.size) : readChain(e.start, e.size));
  }
  return out;
}

// ── BIFF8 ───────────────────────────────────────────────────────────────────

const R = {
  BOF: 0x0809,
  EOF: 0x000a,
  BOUNDSHEET: 0x0085,
  SST: 0x00fc,
  CONTINUE: 0x003c,
  LABELSST: 0x00fd,
  LABEL: 0x0204,
  NUMBER: 0x0203,
  RK: 0x027e,
  MULRK: 0x00bd,
  FORMULA: 0x0006,
  STRING: 0x0207,
  BOOLERR: 0x0205,
  FORMAT: 0x041e,
  XF: 0x00e0,
  DATEMODE: 0x0022,
  FILEPASS: 0x002f,
};

type Rec = { id: number; parts: Uint8Array[] };

/** De records vanaf een positie, met de CONTINUE-records die erbij horen. */
function* records(stream: Uint8Array, from = 0): Generator<Rec> {
  let pos = from;
  let current: Rec | null = null;
  while (pos + 4 <= stream.length) {
    const id = stream[pos] | (stream[pos + 1] << 8);
    const len = stream[pos + 2] | (stream[pos + 3] << 8);
    const data = stream.subarray(pos + 4, Math.min(pos + 4 + len, stream.length));
    pos += 4 + len;
    if (id === R.CONTINUE && current) {
      current.parts.push(data);
      continue;
    }
    if (current) yield current;
    current = { id, parts: [data] };
  }
  if (current) yield current;
}

/** Leest over de stukken van een record heen; bij tekens begint een nieuw stuk met een eigen vlag (1 of 2 bytes per teken). */
class Reader {
  private part = 0;
  private pos = 0;
  constructor(private parts: Uint8Array[]) {}
  private ensure() {
    while (this.part < this.parts.length && this.pos >= this.parts[this.part].length) {
      this.part++;
      this.pos = 0;
    }
    if (this.part >= this.parts.length) throw new XlsError("Een record is korter dan verwacht.");
  }
  byte(): number {
    this.ensure();
    return this.parts[this.part][this.pos++];
  }
  u16(): number {
    return this.byte() | (this.byte() << 8);
  }
  u32(): number {
    return (this.u16() | (this.u16() << 16)) >>> 0;
  }
  skip(n: number) {
    for (let left = n; left > 0; ) {
      this.ensure();
      const take = Math.min(left, this.parts[this.part].length - this.pos);
      this.pos += take;
      left -= take;
    }
  }
  chars(count: number, high: boolean): string {
    let out = "";
    let wide = high;
    for (let left = count; left > 0; ) {
      if (this.part < this.parts.length && this.pos >= this.parts[this.part].length) {
        this.part++;
        this.pos = 0;
        if (this.part >= this.parts.length) throw new XlsError("Een tekst is korter dan verwacht.");
        // Een tekst die over een CONTINUE loopt, krijgt daar opnieuw een vlag.
        wide = (this.parts[this.part][this.pos++] & 1) === 1;
      }
      if (this.part >= this.parts.length) throw new XlsError("Een tekst is korter dan verwacht.");
      const buf = this.parts[this.part];
      const avail = buf.length - this.pos;
      const take = Math.min(left, wide ? Math.floor(avail / 2) : avail);
      if (take === 0) throw new XlsError("Een tekst is afgebroken.");
      for (let i = 0; i < take; i++) {
        out += String.fromCharCode(wide ? buf[this.pos] | (buf[this.pos + 1] << 8) : buf[this.pos]);
        this.pos += wide ? 2 : 1;
      }
      left -= take;
    }
    return out;
  }
  /** XLUnicodeRichExtendedString (in de gedeelde teksten). */
  richString(): string {
    const count = this.u16();
    const flags = this.byte();
    const runs = flags & 0x08 ? this.u16() : 0;
    const ext = flags & 0x04 ? this.u32() : 0;
    const text = this.chars(count, (flags & 1) === 1);
    this.skip(runs * 4 + ext);
    return text;
  }
  /** XLUnicodeString: lengte in 16 bits, een vlag, de tekens. */
  string(): string {
    const count = this.u16();
    const flags = this.byte();
    return this.chars(count, (flags & 1) === 1);
  }
}

const joined = (rec: Rec): DataView => {
  const total = rec.parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of rec.parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return new DataView(out.buffer);
};

/** Een RK-getal: 30 bits met een vlag voor "geheel getal" en een voor "gedeeld door 100". */
export function rkValue(rk: number): number {
  let value: number;
  if (rk & 2) value = (rk | 0) >> 2;
  else {
    const view = new DataView(new ArrayBuffer(8));
    view.setUint32(4, (rk & 0xfffffffc) >>> 0, true);
    value = view.getFloat64(0, true);
  }
  return rk & 1 ? value / 100 : value;
}

const BUILTIN_DATES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

/** Is dit getalformaat een datum of een uur? */
export function isDateFormat(code: string): boolean {
  const plain = code
    .replace(/"[^"]*"/g, "")
    .replace(/\\./g, "")
    .replace(/\[[^\]]*\]/g, "")
    .split(";")[0];
  return /[dmyhs]/i.test(plain) && !/^general$/i.test(plain.trim());
}

/** Een datumgetal van Excel als datum (UTC); een getal onder 1 is een uur op "dag nul" (1899). */
export function excelDate(serial: number, date1904: boolean): Date {
  const days = serial + (date1904 ? 1462 : 0);
  return new Date(Math.round((days - 25569) * 86400000));
}

/** Leest alle werkbladen van een .xls-bestand; elk blad wordt een tabel met tekst, getallen, datums of ja/nee. */
export function readXls(input: ArrayBuffer | Uint8Array): XlsSheet[] {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const streams = readCompound(bytes);
  const stream = streams.get("Workbook") ?? streams.get("Book");
  if (!stream) throw new XlsError("In dit bestand staat geen werkmap.");
  if (!streams.has("Workbook")) throw new XlsError("Dit Excel-bestand is te oud (Excel 95 of vroeger).");

  const sheets: { name: string; offset: number }[] = [];
  const strings: string[] = [];
  const formats = new Map<number, string>();
  const xfFormat: number[] = [];
  let date1904 = false;
  let first = true;
  for (const rec of records(stream)) {
    if (first) {
      if (rec.id !== R.BOF) throw new XlsError("Dit is geen Excel-werkmap.");
      const v = joined(rec);
      if (v.byteLength < 4 || v.getUint16(0, true) !== 0x0600) throw new XlsError("Dit Excel-bestand is te oud (Excel 95 of vroeger).");
      first = false;
      continue;
    }
    if (rec.id === R.EOF) break;
    if (rec.id === R.FILEPASS) throw new XlsError("Dit bestand is beveiligd met een wachtwoord.");
    if (rec.id === R.DATEMODE) date1904 = joined(rec).getUint16(0, true) === 1;
    else if (rec.id === R.XF) xfFormat.push(joined(rec).getUint16(2, true));
    else if (rec.id === R.FORMAT) {
      const r = new Reader(rec.parts);
      const index = r.u16();
      formats.set(index, r.string());
    } else if (rec.id === R.BOUNDSHEET) {
      const r = new Reader(rec.parts);
      const offset = r.u32();
      r.byte(); // zichtbaar of verborgen: we lezen alle bladen
      const type = r.byte();
      const count = r.byte();
      const flags = r.byte();
      const name = r.chars(count, (flags & 1) === 1);
      if (type === 0) sheets.push({ name, offset });
    } else if (rec.id === R.SST) {
      const r = new Reader(rec.parts);
      r.u32();
      const unique = r.u32();
      for (let i = 0; i < unique; i++) strings.push(r.richString());
    }
  }

  const isDate = (xf: number) => {
    const fmt = xfFormat[xf];
    if (fmt === undefined) return false;
    if (BUILTIN_DATES.has(fmt)) return true;
    const code = formats.get(fmt);
    return code !== undefined && isDateFormat(code);
  };
  const number = (value: number, xf: number): unknown => (isDate(xf) ? excelDate(value, date1904) : value);

  return sheets.map(({ name, offset }) => {
    const cells = new Map<number, Map<number, unknown>>();
    const put = (row: number, col: number, value: unknown) => {
      let r = cells.get(row);
      if (!r) cells.set(row, (r = new Map()));
      r.set(col, value);
    };
    let pendingString: { row: number; col: number } | null = null;
    let started = false;
    for (const rec of records(stream, offset)) {
      if (rec.id === R.BOF) {
        if (started) break;
        started = true;
        continue;
      }
      if (rec.id === R.EOF) break;
      const v = joined(rec);
      if (v.byteLength < 6 && rec.id !== R.STRING) continue;
      switch (rec.id) {
        case R.LABELSST:
          put(v.getUint16(0, true), v.getUint16(2, true), strings[v.getUint32(6, true)] ?? "");
          break;
        case R.LABEL: {
          const r = new Reader(rec.parts);
          const row = r.u16();
          const col = r.u16();
          r.u16();
          put(row, col, r.string());
          break;
        }
        case R.NUMBER:
          put(v.getUint16(0, true), v.getUint16(2, true), number(v.getFloat64(6, true), v.getUint16(4, true)));
          break;
        case R.RK:
          put(v.getUint16(0, true), v.getUint16(2, true), number(rkValue(v.getUint32(6, true)), v.getUint16(4, true)));
          break;
        case R.MULRK: {
          const row = v.getUint16(0, true);
          const firstCol = v.getUint16(2, true);
          const n = (v.byteLength - 6) / 6;
          for (let i = 0; i < n; i++) put(row, firstCol + i, number(rkValue(v.getUint32(4 + i * 6 + 2, true)), v.getUint16(4 + i * 6, true)));
          break;
        }
        case R.BOOLERR:
          if (v.getUint8(7) === 0) put(v.getUint16(0, true), v.getUint16(2, true), v.getUint8(6) === 1);
          break;
        case R.FORMULA: {
          const row = v.getUint16(0, true);
          const col = v.getUint16(2, true);
          if (v.getUint16(12, true) === 0xffff) {
            const kind = v.getUint8(6);
            if (kind === 0) pendingString = { row, col };
            else if (kind === 1) put(row, col, v.getUint8(8) === 1);
          } else put(row, col, number(v.getFloat64(6, true), v.getUint16(4, true)));
          break;
        }
        case R.STRING:
          if (pendingString) put(pendingString.row, pendingString.col, new Reader(rec.parts).string());
          pendingString = null;
          break;
      }
    }
    const rows = [...cells.keys()].sort((a, b) => a - b);
    const data = rows.map((row) => {
      const r = cells.get(row)!;
      const width = Math.max(...r.keys()) + 1;
      return Array.from({ length: Math.min(width, 256) }, (_, col) => r.get(col) ?? null);
    });
    return { sheet: name, data };
  });
}
