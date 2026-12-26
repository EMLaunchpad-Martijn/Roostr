import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { ascSchool, xmlElements } from "./asc";
import { guessRoomType } from "./import";
import { decodeText, readSchoolFiles, SchoolFilesError } from "./school-files";
import { parseSchoolData, type SchoolData } from "./school-schema";
import { untisFileNumber, untisSchool } from "./untis";
import { applyWorkbook, planWorkbook } from "./workbook";

const empty = (): SchoolData => ({
  grid: { days: ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"], periods: ["1", "2", "3", "4", "5", "6"], closed: [{ day: 2, period: 5 }] },
  teachers: [],
  classes: [],
  rooms: [],
  lessons: [],
});

const fixture = async (name: string) => ({ name: name.split("/").pop()!, bytes: new Uint8Array(await readFile(new URL(`./fixtures/${name}`, import.meta.url))) });
const untisNames = ["GPU001.TXT", "GPU002.TXT", "GPU003.TXT", "GPU004.TXT", "GPU005.TXT", "GPU006.TXT", "GPU016.TXT"];
const untisFixture = () => Promise.all(untisNames.map((n) => fixture(`untis/${n}`)));

/** Leest de tabellen in zoals het venster dat doet, en geeft de school met namen in plaats van id's. */
function load(school: ReturnType<typeof readSchoolFiles>, into = empty()) {
  const plan = planWorkbook(school.sheets);
  assert.deepEqual(plan.unknown, [], "elke tabel wordt herkend");
  const result = applyWorkbook(into, plan);
  const check = parseSchoolData(result.data);
  assert.ok(check.ok, check.ok ? "" : check.error);
  const data = result.data;
  const teacher = new Map(data.teachers.map((t) => [t.id, t.name]));
  const klas = new Map(data.classes.map((c) => [c.id, c.name]));
  const room = new Map(data.rooms.map((r) => [r.id, r.name]));
  return {
    result,
    data,
    lessons: data.lessons.map((l) =>
      [
        l.subject,
        l.teacher_ids.map((id) => teacher.get(id)).join(" + "),
        l.class_ids.map((id) => klas.get(id)).join(" + "),
        `${l.hours}u`,
        l.double_periods ? `${l.double_periods}x${l.block_size ?? 2}` : "",
        l.cluster ?? "",
        l.room_type,
        (l.room_ids ?? []).map((id) => room.get(id)).join(" + "),
        l.size ?? "",
        l.week ?? "",
      ]
        .filter((part) => part !== "")
        .join(" | "),
    ),
    problems: result.parts.flatMap((p) => [
      ...p.result.skipped.filter((s) => !s.known).map((s) => `${p.rowNames?.[s.row - 1] ?? `rij ${s.row}`}: ${s.reason}`),
      ...p.result.warnings.map((w) => `${p.rowNames?.[w.row - 1] ?? `rij ${w.row}`}: ${w.reason}`),
    ]),
  };
}

test("de bestanden van Untis worden herkend aan hun naam", () => {
  assert.equal(untisFileNumber("GPU002.TXT"), 2);
  assert.equal(untisFileNumber("gpu016.txt"), 16);
  assert.equal(untisFileNumber("C:\\export\\GPU5.TXT"), 5);
  assert.equal(untisFileNumber("lessen.txt"), null);
});

test("een school uit Untis: lokalen, klassen, leerkrachten, lessen en tijdwensen", async () => {
  const school = readSchoolFiles(await untisFixture(), 6);
  assert.equal(school.program, "Untis");
  assert.deepEqual(school.ignored, []);
  const { data, lessons, problems, result } = load(school);

  assert.deepEqual(
    data.rooms.map((r) => [r.name, r.type, r.capacity]),
    [
      ["A101", "klas", 28],
      ["A102", "klas", 28],
      ["LAB1", "labo", 24],
      ["LAB2", "labo", 24],
      ["SPH", "sport", 60],
    ],
  );
  const room = (name: string) => data.rooms.find((r) => r.name === name)!.id;
  assert.deepEqual(
    data.classes.map((c) => [c.name, c.size, c.max_periods_per_day ?? null, c.home_room_id]),
    [
      ["1A", 24, 7, room("A101")],
      ["1B", 22, null, room("A102")],
    ],
  );
  // De É komt uit een bestand in de tekenset van Windows.
  assert.deepEqual(
    data.teachers.map((t) => [t.name, t.max_periods_per_day ?? null, t.home_room_id ?? null]),
    [
      ["An Peeters", 6, room("A101")],
      ["Bart Janssens", null, null],
      ["Carine Claes", null, room("LAB1")],
      ["Dirk Willems", null, null],
      ["Élise Dubois", null, null],
    ],
  );
  assert.deepEqual(lessons, [
    "Wiskunde | An Peeters | 1A | 4u | klas",
    "Wiskunde | An Peeters | 1B | 4u | klas",
    "Nederlands | Bart Janssens | 1A | 5u | 1x2 | klas",
    // Het vaklokaal van het vak, met het uitwijklokaal erachter.
    "Natuurwetenschappen | Carine Claes | 1A | 2u | 1x2 | labo | LAB1 + LAB2",
    "Lichamelijke opvoeding | Dirk Willems | 1A + 1B | 2u | sport | SPH | 46",
    // Een koppeling: twee groepen die tegelijk les hebben, elk met de helft van de 46 leerlingen.
    "Godsdienst | Bart Janssens | 1A + 1B | 2u | Untis 6 | klas | 23",
    "Zedenleer | Élise Dubois | 1A + 1B | 2u | Untis 6 | klas | 23",
    "Frans | Élise Dubois | 1A | 3u | klas",
    // Een les zonder leerkracht komt mee: de leerkracht kies je later.
    "Frans | 1B | 3u | klas",
  ]);
  assert.deepEqual(problems, ["les 8: nog geen leerkracht, kies er later een"]);

  const slots = (name: string, list: "unavailable" | "wishes") => {
    const t = data.teachers.find((x) => x.name === name)!;
    return (list === "unavailable" ? t.unavailable : t.wishes.map((w) => w.slot)).map((s) => `${s.day}/${s.period}`).sort();
  };
  assert.deepEqual(slots("Carine Claes", "unavailable"), ["0/0", "0/1", "0/2", "0/3", "0/4", "0/5"]);
  assert.deepEqual(slots("Élise Dubois", "wishes"), ["2/0", "2/1"]);
  assert.deepEqual(slots("An Peeters", "unavailable"), []);

  const notes = school.notes.join("\n");
  assert.match(notes, /1 les uit Untis is een koppeling/);
  assert.match(notes, /1 les zonder lesuren per week is weggelaten/);
  assert.match(notes, /1 les geldt in Untis maar een deel van het jaar/);
  assert.match(notes, /1 tijdwens met een plus/);
  assert.match(notes, /1 tijdwens van klassen, lokalen of vakken is niet overgenomen/);
  assert.match(notes, /GPU001\.TXT is het rooster dat Untis maakte/);

  // Nog eens inlezen verdubbelt niets.
  const again = load(school, result.data);
  assert.equal(again.data.lessons.length, 9);
  assert.equal(again.data.teachers.length, 5);
  assert.equal(again.data.rooms.length, 5);
});

test("Untis met puntkomma's, zonder de lijsten van vakken en leerkrachten", () => {
  const school = untisSchool([
    { name: "GPU002.TXT", text: '12;2,5;;;"3A~3B";"VDB";"L&O";"T1"\n12;2,5;;;"3A~3B";"MRT";"L&O";"T1"\n13;4;;;"3A";"VDB";"WI";;;;;"WA"\n' },
    { name: "notities.txt", text: "niets" },
  ]);
  assert.deepEqual(school.ignored, ["notities.txt"]);
  const { lessons, data } = load({ ...school });
  assert.deepEqual(lessons, [
    // Zelfde vak in hetzelfde lokaal: de twee leerkrachten geven samen les. Het lokaal bestaat niet in Roostr.
    "L&O | VDB + MRT | 3A + 3B | 3u | klas",
    "WI | VDB | 3A | 4u | klas | A",
  ]);
  assert.equal(data.classes.length, 2);
  assert.match(school.notes.join("\n"), /geen heel aantal lesuren/);
});

test("twee leerkrachten met dezelfde naam in Untis blijven twee leerkrachten", () => {
  const line = (short: string, first: string) => [short, "Peeters", ...Array(26).fill(""), first].map((c) => `"${c}"`).join(",");
  const school = untisSchool([{ name: "GPU004.TXT", text: `${line("PEA", "An")}\n${line("PEB", "An")}\n${line("PET", "Tom")}\n` }]);
  assert.deepEqual(
    school.sheets[0].rows.slice(1).map((r) => r[0]),
    ["An Peeters (PEA)", "An Peeters (PEB)", "Tom Peeters"],
  );
});

test("XML lezen: attributen, tekens als &amp; en commentaar", () => {
  assert.deepEqual(xmlElements(`<?xml version="1.0"?><a><!-- <weg x="1"/> --><Les id='7' Naam="M &amp; S &#233;&#xE9;" leeg=""/></a>`), [
    { name: "a", attrs: {} },
    { name: "les", attrs: { id: "7", naam: "M & S éé", leeg: "" } },
  ]);
});

test("een school uit aSc Timetables: campussen, blokken, deelgroepen en A/B-weken", async () => {
  const school = readSchoolFiles([await fixture("asc.xml")], 6);
  assert.equal(school.program, "aSc Timetables");
  const { data, lessons, problems } = load(school);
  assert.deepEqual(
    data.rooms.map((r) => [r.name, r.type, r.capacity, r.campus]),
    [
      ["A101", "klas", 28, "Campus Noord"],
      ["A102", "klas", 28, "Campus Noord"],
      ["Labo 1", "labo", 24, "Campus Noord"],
      ["Labo 2", "labo", 24, "Campus Noord"],
      ["Sporthal", "sport", 30, "Campus Zuid"],
      ["Turnzaal", "sport", 30, "Campus Zuid"],
    ],
  );
  assert.deepEqual(
    data.classes.map((c) => [c.name, c.size, data.rooms.find((r) => r.id === c.home_room_id)?.name]),
    [
      ["1A", 24, "A101"],
      ["1B", 22, "A102"],
    ],
  );
  assert.deepEqual(data.teachers.map((t) => t.name), ["An Peeters", "Bart Janssens", "Carine Claes", "Dirk Willems", "Élise Dubois"]);
  assert.deepEqual(lessons, [
    "Wiskunde | An Peeters | 1A | 4u | klas",
    // Drie losse lesuren en één keer twee na elkaar: één lesopdracht van vijf uur met een blokuur.
    "Nederlands | Bart Janssens | 1A | 5u | 1x2 | klas",
    // Jongens en meisjes hebben tegelijk LO, elk in een eigen zaal.
    "Lichamelijke opvoeding | Dirk Willems | 1A | 2u | 1x2 | Groepen 1 1A | sport | Sporthal | 13",
    "Lichamelijke opvoeding | Carine Claes | 1A | 2u | 1x2 | Groepen 1 1A | sport | Turnzaal | 11",
    "Aardrijkskunde | Élise Dubois | 1B | 1u | klas | A",
    "Geschiedenis | Bart Janssens | 1B | 1u | klas | B",
    "Natuurwetenschappen | Carine Claes | 1A | 2u | labo | Labo 1 + Labo 2",
    "Mens & samenleving | Élise Dubois + Bart Janssens | 1B | 1u | klas",
  ]);
  assert.deepEqual(problems, []);
  const notes = school.notes.join("\n");
  assert.match(notes, /staan in 1 cluster/);
  assert.match(notes, /1 les mag in aSc maar op bepaalde dagen/);
  assert.match(notes, /aSc telt 7 lesuren per dag, de dagindeling in Roostr 6/);
  assert.match(notes, /het rooster dat aSc maakte/);
});

test("aSc: een andere tekenset, drie weken en een les van vijf lesuren na elkaar", () => {
  const xml = `<?xml version="1.0" encoding="windows-1250"?>
<timetable>
  <weeksdef id="W1" weeks="100"/>
  <subject id="S" name="Čeština"/>
  <teacher id="T" firstname="Jiří" lastname="Novák" short="NOV"/>
  <class id="C" name="1.A" short="1.A"/>
  <lesson id="L" subjectid="S" classids="C" teacherids="T" periodspercard="5" periodsperweek="5,0" weeksdefid="W1"/>
  <lesson id="M" subjectid="S" classids="C" teacherids="T" periodspercard="1" periodsperweek="0"/>
</timetable>`;
  // windows-1250: Č = C8, š = 9A, ř = F8, í = ED, á = E1
  const bytes = Uint8Array.from([...xml].map((ch) => ({ Č: 0xc8, š: 0x9a, ř: 0xf8, í: 0xed, á: 0xe1 })[ch] ?? ch.charCodeAt(0)));
  const school = readSchoolFiles([{ name: "export.xml", bytes }], 8);
  const { lessons } = load(school);
  assert.deepEqual(lessons, ["Čeština | Jiří Novák | 1.A | 5u | klas"]);
  const notes = school.notes.join("\n");
  assert.match(notes, /1 les duurt langer dan vier lesuren na elkaar/);
  assert.match(notes, /1 les staat niet elke week/);
  assert.match(notes, /1 les zonder lesuren per week is weggelaten/);
  assert.equal(ascSchool("<timetable></timetable>", "leeg.xml", 8).sheets.length, 0);
});

test("tekst lezen: UTF-8, de tekenset van Windows en UTF-16", () => {
  assert.equal(decodeText(new TextEncoder().encode("Élise")), "Élise");
  assert.equal(decodeText(Uint8Array.from([0xc9, 0x6c, 0x69, 0x73, 0x65])), "Élise");
  assert.equal(decodeText(Uint8Array.from([0xff, 0xfe, 0xc9, 0x00, 0x6c, 0x00])), "\uFEFFÉl".replace("\uFEFF", ""));
});

test("bestanden die Roostr niet kent krijgen een duidelijke melding", () => {
  const text = (name: string, content: string) => ({ name, bytes: new TextEncoder().encode(content) });
  const message = (files: { name: string; bytes: Uint8Array }[]) => {
    try {
      readSchoolFiles(files, 8);
    } catch (e) {
      assert.ok(e instanceof SchoolFilesError);
      return e.message;
    }
    return "geen fout";
  };
  assert.match(message([]), /Kies eerst een bestand/);
  assert.match(message([text("lessen.txt", "a,b,c")]), /herkent deze bestanden niet/);
  assert.match(message([text("rooster.xml", "<rooster><les/></rooster>")]), /komt niet uit aSc Timetables/);
  assert.match(message([text("leeg.xml", "<timetable></timetable>")]), /staan geen lessen/);
  assert.match(message([text("GPU010.TXT", '"x"')]), /staan geen lessen, klassen/);
  assert.match(message([{ name: "school.xlsx", bytes: Uint8Array.from([0x50, 0x4b, 3, 4]) }]), /Hele school inlezen uit Excel/);
});

test("de soort lokaal uit de naam", () => {
  assert.equal(guessRoomType("LAB1", "Labo 1"), "labo");
  assert.equal(guessRoomType("Sporthal"), "sport");
  assert.equal(guessRoomType("C2", "Computerklas"), "computer");
  assert.equal(guessRoomType("A101", "Lokaal A101"), "klas");
  assert.equal(guessRoomType("Klaslokaal 3"), "klas");
});
