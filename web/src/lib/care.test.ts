import assert from "node:assert/strict";
import { test } from "node:test";
import { activeOn, carePlanOn, careWhen, overlapping, careRoomSlots, careHours, careIssues, careLoad, careLoadText, careOf, careOptions, cleanCarePlan, onlyClasses, onlyStaff, periodsFollow, planCare, pruneCarePlan, sessionsText, subjectsOfClasses, titularClassIds, type CarePlan } from "./care";
import type { SchoolData } from "./school-schema";
import type { Lesson, Placement } from "./types";

const lesson = (id: string, subject: string, teacher_ids: string[], class_ids: string[]): Lesson => ({ id, subject, teacher_ids, class_ids, hours: 1, room_type: "klas" });

// Twee dagen, drie lesuren. 1A: ma Wiskunde-PAV-Praktijk, di Wiskunde-PAV-(geen les).
function school(): SchoolData {
  return {
    grid: { days: ["ma", "di"], periods: ["1", "2", "3"], closed: [], lunch_after: 1, holidays: [] },
    teachers: [
      { id: "an", name: "An", unavailable: [], wishes: [] },
      { id: "kine", name: "Kim", unavailable: [], wishes: [], role: "therapeut" },
      { id: "logo", name: "Lien", unavailable: [{ day: 1, period: 0 }], wishes: [], role: "therapeut" },
    ],
    classes: [{ id: "1a", name: "1A", size: 8, unavailable: [] }],
    rooms: [{ id: "r", name: "A1", type: "klas", capacity: 10 }],
    lessons: [lesson("wisk", "Wiskunde", ["an"], ["1a"]), lesson("pav", "PAV", ["an"], ["1a"]), lesson("prak", "Praktijk", ["kine"], ["1a"])],
  } as SchoolData;
}
const placements: Placement[] = [
  { lesson_id: "wisk", day: 0, period: 0, room_id: "r" },
  { lesson_id: "pav", day: 0, period: 1, room_id: "r" },
  { lesson_id: "prak", day: 0, period: 2, room_id: "r" },
  { lesson_id: "wisk", day: 1, period: 0, room_id: "r" },
  { lesson_id: "pav", day: 1, period: 1, room_id: "r" },
];
const item = (id: string, staffId: string, extra: Partial<CarePlan["items"][number]> = {}) => ({ id, staffId, label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [], ...extra });

test("uren voor begeleiding: de klas heeft les, de begeleider is vrij, geen vak dat de leerling niet mag missen", () => {
  const data = school();
  const plan: CarePlan = { items: [item("k", "kine", { avoid: ["wiskunde"] })], slots: [] };
  const options = careOptions(data, placements, plan, "k");
  // Wiskunde mag niet, Praktijk geeft Kim zelf, dinsdag 3de lesuur heeft 1A geen les.
  assert.deepEqual(options.map((o) => `${o.day}-${o.period}`).sort(), ["0-1", "1-1"]);
  assert.deepEqual(options.find((o) => o.day === 0)?.subjects, ["PAV"]);
  assert.ok(options[0].day === 0, "maandag is Kim toch op school");
  assert.ok(options[0].reasons.includes("begeleider is die dag op school"));
});

test("inplannen: verspreid over de dagen, nooit twee begeleiders tegelijk voor dezelfde leerling", () => {
  const data = school();
  const plan: CarePlan = { items: [item("k", "kine", { sessions: 2 }), item("l", "logo", { sessions: 2 })], slots: [] };
  const next = planCare(data, placements, plan);
  const { slots, short } = careIssues(data, placements, next);
  assert.equal(slots.size, 0);
  const kim = next.slots.filter((s) => s.itemId === "k");
  const lien = next.slots.filter((s) => s.itemId === "l");
  assert.equal(new Set(kim.map((s) => s.day)).size, kim.length, "Kim niet twee keer op dezelfde dag");
  for (const a of kim) assert.ok(!lien.some((b) => b.day === a.day && b.period === a.period), "J.D. kan niet op twee plaatsen zijn");
  assert.ok(!lien.some((s) => s.day === 1 && s.period === 0), "Lien is dinsdag het 1ste lesuur niet beschikbaar");
  // 1A heeft vier lesuren zonder Kim; samen vragen ze er vier, dus alles past of er blijft iets open.
  assert.equal(kim.length + lien.length + [...short.values()].reduce((a, b) => a + b, 0), 4);
});

test("een uur dat niet meer kan (rooster gewijzigd) wordt gemeld en valt weg bij opnieuw inplannen", () => {
  const data = school();
  const plan: CarePlan = { items: [item("k", "kine")], slots: [{ itemId: "k", day: 0, period: 2 }] };
  const { slots, short } = careIssues(data, placements, plan);
  assert.equal([...slots.values()][0], "Kim geeft dan zelf les.");
  assert.equal(short.get("k"), 1);
  const next = planCare(data, placements, plan);
  assert.equal(next.slots.length, 1);
  assert.notDeepEqual(next.slots[0], { itemId: "k", day: 0, period: 2 });
  // Minder uren per week: het teveel valt weg.
  const fewer = planCare(data, placements, { items: [item("k", "kine", { sessions: 1 })], slots: [{ itemId: "k", day: 0, period: 1 }, { itemId: "k", day: 1, period: 1 }] });
  assert.deepEqual(fewer.slots, [{ itemId: "k", day: 0, period: 1 }]);
});

test("wat de browser stuurt, wat een begeleider ziet en wat overblijft na verwijderen", () => {
  const data = school();
  const ok = cleanCarePlan(data, { items: [item("k", "kine", { avoid: [" PAV ", "PAV", 3] as unknown as string[] })], slots: [{ itemId: "k", day: 0, period: 1 }, { itemId: "k", day: 9, period: 0 }, { itemId: "x", day: 0, period: 0 }] });
  assert.ok(ok.ok);
  assert.deepEqual(ok.value.items[0].avoid, ["PAV"]);
  assert.deepEqual(ok.value.slots, [{ itemId: "k", day: 0, period: 1 }]);
  assert.equal(cleanCarePlan(data, { items: [item("k", "kine", { label: "x".repeat(41) })] }).ok, false);
  assert.equal(cleanCarePlan(data, { items: [item("k", "niemand")] }).ok, false);
  assert.equal(cleanCarePlan(data, { items: [item("k", "kine", { sessions: 0 })] }).ok, false);
  const plan = ok.value;
  assert.equal(careOf(plan, "kine").length, 1);
  assert.deepEqual(onlyStaff(plan, "logo"), { items: [], slots: [] });
  assert.deepEqual(onlyStaff(plan, null), { items: [], slots: [] });
  assert.deepEqual(pruneCarePlan({ ...data, teachers: data.teachers.filter((t) => t.id !== "kine") }, plan), { items: [], slots: [] });
  assert.deepEqual(subjectsOfClasses(data, ["1a"]), ["PAV", "Praktijk", "Wiskunde"]);
});

test("een groepje uit twee klassen: alleen uren waarop beide klassen les hebben, en oude gegevens met één klas", () => {
  const data = school();
  data.classes.push({ id: "1b", name: "1B", size: 8, unavailable: [] });
  data.lessons.push(lesson("wisk1b", "Wiskunde", ["an"], ["1b"]));
  // 1B heeft alleen maandag het 2de lesuur les (Wiskunde, maar An geeft dan PAV aan 1A: voor de test telt alleen 1B).
  const extra: Placement[] = [...placements, { lesson_id: "wisk1b", day: 0, period: 1, room_id: "r" }];
  const plan: CarePlan = { items: [item("g", "kine", { label: "Sova", classIds: ["1a", "1b"] })], slots: [] };
  assert.deepEqual(careOptions(data, extra, plan, "g").map((o) => [o.day, o.period, o.subjects]), [[0, 1, ["PAV", "Wiskunde"]]]);
  const avoid: CarePlan = { items: [item("g", "kine", { label: "Sova", classIds: ["1a", "1b"], avoid: ["Wiskunde"] })], slots: [{ itemId: "g", day: 0, period: 1 }] };
  assert.equal([...careIssues(data, extra, avoid).slots.values()][0], "1B mist dan Wiskunde.");
  // Wat bewaard werd met één klas (classId), wordt een lijst.
  const old = cleanCarePlan(data, { items: [{ id: "k", staffId: "kine", label: "J.D.", classId: "1a", sessions: 1, avoid: [] }], slots: [] });
  assert.ok(old.ok);
  assert.deepEqual(old.value.items[0].classIds, ["1a"]);
  assert.deepEqual(pruneCarePlan({ ...data, classes: data.classes.filter((c) => c.id !== "1b") }, plan).items[0].classIds, ["1a"], "een verwijderde klas valt uit het groepje");
});

test("een stagedag van de leerling: geen uur voorgesteld, een uur dat er al staat blijft", () => {
  const data = school();
  const away = new Map([["k", new Set([0])]]);
  const plan: CarePlan = { items: [item("k", "kine")], slots: [] };
  assert.ok(careOptions(data, placements, plan, "k", away).every((o) => o.day !== 0));
  assert.ok(planCare(data, placements, plan, away).slots.every((s) => s.day !== 0));
  const kept = planCare(data, placements, { ...plan, slots: [{ itemId: "k", day: 0, period: 1 }] }, away);
  assert.deepEqual(kept.slots, [{ itemId: "k", day: 0, period: 1 }]);
});

test("hoe vol de week van een begeleider is: begeleiding, eigen lessen en de opdracht", () => {
  const data = school();
  const plan: CarePlan = { items: [item("k", "kine", { sessions: 2 }), item("x", "kine", { label: "K.L." })], slots: [{ itemId: "k", day: 0, period: 1 }] };
  const load = careLoad(data, plan, "kine");
  assert.deepEqual(load, { planned: 1, asked: 3, teaching: 1, target: null });
  assert.equal(careLoadText(load), "1 van 3 uren begeleiding ingepland en 1 lesuur les.");
  assert.equal(careLoadText({ ...load, target: 4 }), "1 van 3 uren begeleiding ingepland en 1 lesuur les: samen 2, de opdracht is 4.");
  assert.equal(careLoadText({ ...load, target: 1 }), "1 van 3 uren begeleiding ingepland en 1 lesuur les: samen 2, 1 meer dan de opdracht van 1.");
  assert.equal(careLoadText({ planned: 1, asked: 1, teaching: 0, target: 1 }), "1 van 1 uur begeleiding ingepland: samen 1, precies de opdracht.");
});

test("een vast lokaal voor de begeleiding: niet als er les is, niet als er al iemand begeleidt, weg als het lokaal verdwijnt", () => {
  const data = { ...school(), rooms: [{ id: "r", name: "A1", type: "klas", capacity: 10 }, { id: "therapie", name: "Therapie", type: "klas", capacity: 4, unavailable: [{ day: 1, period: 1 }] }] } as SchoolData;
  // In A1 is er altijd les: geen enkel uur kan.
  const inA1: CarePlan = { items: [item("k", "kine", { roomId: "r" })], slots: [] };
  assert.deepEqual(careOptions(data, placements, inA1, "k"), []);
  // Het therapielokaal is dinsdag het 2de lesuur niet beschikbaar; Lien heeft het maandag het 2de lesuur al.
  const shared: CarePlan = {
    items: [item("k", "kine", { roomId: "therapie" }), item("l", "logo", { label: "M.N.", roomId: "therapie" })],
    slots: [{ itemId: "l", day: 0, period: 1 }],
  };
  assert.deepEqual(careOptions(data, placements, shared, "k").map((o) => `${o.day}-${o.period}`).sort(), ["0-0", "1-0"]);
  const clash: CarePlan = { ...shared, slots: [...shared.slots, { itemId: "k", day: 0, period: 1 }, { itemId: "k", day: 1, period: 1 }] };
  const why = [...careIssues(data, placements, clash).slots.values()].sort();
  assert.deepEqual(why, ["In Therapie heeft J.D. dan al begeleiding.", "In Therapie heeft M.N. dan al begeleiding.", "Therapie is dan niet beschikbaar."]);
  // Bewaren: een onbekend lokaal valt stil weg; na het verwijderen van het lokaal ook.
  const clean = cleanCarePlan(data, { items: [item("k", "kine", { roomId: "therapie" }), item("l", "logo", { roomId: "weg" })], slots: [] });
  assert.ok(clean.ok);
  assert.deepEqual(clean.value.items.map((i) => i.roomId), ["therapie", undefined]);
  const pruned = pruneCarePlan({ ...data, rooms: [data.rooms[0]] }, clean.value);
  assert.equal(pruned.items[0].roomId, undefined);
  assert.ok(!("roomId" in pruned.items[0]));
});

test("begeleiding in de klas: elk lesuur van de klas kan (geen vak om te vermijden, geen lokaal), niet tegelijk met andere begeleiding", () => {
  const data = school();
  const plan: CarePlan = { items: [item("k", "logo", { inClass: true, avoid: ["Wiskunde"] }), item("x", "kine", { roomId: "r" })], slots: [{ itemId: "x", day: 0, period: 0 }] };
  // Wiskunde mag nu wel (de leerling mist niets); Lien is dinsdag het 1ste niet beschikbaar; maandag 1ste heeft J.D. al kine.
  assert.deepEqual(careOptions(data, placements, plan, "k").map((o) => `${o.day}-${o.period}`).sort(), ["0-1", "0-2", "1-1"]);
  const clean = cleanCarePlan(data, { items: [item("k", "logo", { inClass: true, avoid: ["Wiskunde"], roomId: "r" })], slots: [] });
  assert.ok(clean.ok);
  assert.deepEqual([clean.value.items[0].inClass, clean.value.items[0].avoid, clean.value.items[0].roomId], [true, [], undefined]);
});

test("wat de leerling al mist bij een andere begeleider telt mee, en de helft van een vak missen liever niet", () => {
  const data = school();
  // J.D. mist PAV al op maandag bij Kim; voor Lien weegt PAV dan minder.
  const plan: CarePlan = { items: [item("k", "kine"), item("l", "logo")], slots: [{ itemId: "k", day: 0, period: 1 }] };
  const options = careOptions(data, placements, plan, "l");
  const pav = options.find((o) => o.day === 1 && o.period === 1);
  assert.ok(pav?.reasons.includes("mist dat vak al"));
  assert.ok(pav?.reasons.includes("mist dan de helft van dat vak"), "PAV heeft 1 lesuur per week");
  assert.ok(options.indexOf(pav!) > 0, "een ander uur gaat voor");
});

test("een leerling die op vaste uren niet op school is: daar geen begeleiding; bewaren kijkt alles na", () => {
  const data = school();
  const plan: CarePlan = { items: [item("k", "kine")], slots: [{ itemId: "k", day: 0, period: 1 }], away: [{ id: "a", label: "j.d.", classId: "1a", slots: [{ day: 0, period: 1 }, { day: 1, period: 1 }] }] };
  assert.deepEqual(careOptions(data, placements, plan, "k").map((o) => `${o.day}-${o.period}`).sort(), ["0-0", "1-0"], "niet maandag of dinsdag het 2de lesuur");
  assert.deepEqual([...careIssues(data, placements, plan).slots.values()], ["De leerling is dan niet op school."]);
  const clean = cleanCarePlan(data, { ...plan, away: [{ id: "a", label: " J.D. ", classId: "1a", slots: [{ day: 1, period: 1 }, { day: 0, period: 1 }, { day: 0, period: 1 }, { day: 9, period: 0 }] }] });
  assert.ok(clean.ok);
  assert.deepEqual(clean.value.away, [{ id: "a", label: "J.D.", classId: "1a", slots: [{ day: 0, period: 1 }, { day: 1, period: 1 }] }]);
  assert.equal(cleanCarePlan(data, { ...plan, away: [{ id: "a", label: "X", classId: "weg", slots: [] }] }).ok, false);
  assert.equal(pruneCarePlan({ ...data, classes: [] }, plan).away, undefined);
  assert.equal(onlyStaff(plan, "logo").away, undefined, "wie J.D. niet begeleidt, ziet het niet");
  assert.equal(onlyStaff(plan, "kine").away?.length, 1);
});

test("twee lesuren na elkaar: nooit over de middagpauze, beide uren moeten kunnen", () => {
  const data = school();
  assert.ok(periodsFollow(data.grid, 0));
  assert.ok(!periodsFollow(data.grid, 1), "middagpauze na het 2de lesuur");
  assert.ok(!periodsFollow(data.grid, 2), "geen lesuur erna");
  const plan: CarePlan = { items: [item("l", "logo", { pair: true })], slots: [] };
  assert.equal(careHours(plan.items[0]), 2);
  assert.equal(sessionsText(plan.items[0]), "1 keer per week, telkens 2 lesuren na elkaar");
  const options = careOptions(data, placements, plan, "l");
  // Dinsdag is Lien het 1ste lesuur niet beschikbaar en heeft 1A het 3de lesuur geen les.
  assert.deepEqual(options.map((o) => `${o.day}-${o.period}`), ["0-0"]);
  assert.equal(options[0].pair, true);
  assert.deepEqual(options[0].subjects, ["Wiskunde", "PAV"]);
  const next = planCare(data, placements, plan);
  assert.deepEqual(next.slots, [{ itemId: "l", day: 0, period: 0 }, { itemId: "l", day: 0, period: 1 }]);
  assert.equal(careIssues(data, placements, next).slots.size, 0);
  assert.equal(careLoad(data, next, "logo").asked, 2);
});

test("twee lesuren na elkaar: een uur zonder partner wordt gemeld en opnieuw ingepland", () => {
  const data = school();
  const plan: CarePlan = { items: [item("l", "logo", { pair: true })], slots: [{ itemId: "l", day: 0, period: 1 }] };
  const { slots, short } = careIssues(data, placements, plan);
  assert.equal([...slots.values()][0], "Twee lesuren na elkaar: het andere lesuur ontbreekt.");
  assert.equal(short.get("l"), 2);
  assert.deepEqual(planCare(data, placements, plan).slots, [{ itemId: "l", day: 0, period: 0 }, { itemId: "l", day: 0, period: 1 }]);
  // Bewaren houdt pair bij; zonder pair blijft het een gewone begeleiding.
  const cleaned = cleanCarePlan(data, { items: [item("l", "logo", { pair: true, sessions: 2 })], slots: [0, 1, 2, 0].map((period, i) => ({ itemId: "l", day: i < 3 ? 0 : 1, period })) });
  assert.ok(cleaned.ok);
  assert.equal(cleaned.value.items[0].pair, true);
  assert.equal(cleaned.value.slots.length, 4, "vier lesuren per week");
});

test("een begeleiding die maar een tijd loopt", () => {
  const data = school();
  const feb = item("k", "kine", { from: "2027-02-01", until: "2027-06-30" });
  assert.ok(activeOn(feb, "2027-02-01") && activeOn(feb, "2027-06-30"));
  assert.ok(!activeOn(feb, "2027-01-31") && !activeOn(feb, "2027-07-01"));
  assert.ok(activeOn({}, "2027-01-01"));
  assert.equal(careWhen(feb), "van maandag 1 februari 2027 tot en met woensdag 30 juni 2027");
  assert.equal(careWhen({ from: "2027-02-01" }), "vanaf maandag 1 februari 2027");
  assert.equal(careWhen({}), "");
  // Tot januari en vanaf februari lopen nooit tegelijk: dan mogen ze hetzelfde uur hebben bij dezelfde begeleider.
  const jan = item("j", "kine", { label: "X.Y.", until: "2027-01-31" });
  assert.ok(!overlapping(feb, jan));
  assert.ok(overlapping(feb, item("z", "kine")), "zonder datums loopt een begeleiding altijd");
  const plan: CarePlan = { items: [feb, jan], slots: [{ itemId: "k", day: 0, period: 1 }, { itemId: "j", day: 0, period: 1 }] };
  assert.equal(careIssues(data, placements, plan).slots.size, 0);
  assert.deepEqual(carePlanOn(plan, "2027-01-15").items.map((i) => i.id), ["j"]);
  assert.deepEqual(carePlanOn(plan, "2027-01-15").slots, [{ itemId: "j", day: 0, period: 1 }]);
  assert.deepEqual(careRoomSlots({ ...plan, items: [{ ...feb, roomId: "r" }, jan] }), [{ roomId: "r", day: 0, period: 1, staffId: "kine", from: "2027-02-01", until: "2027-06-30" }]);
  // Bewaren: datums blijven, een begin na het einde wordt geweigerd.
  const cleaned = cleanCarePlan(data, plan);
  assert.ok(cleaned.ok && cleaned.value.items[0].from === "2027-02-01" && cleaned.value.items[1].until === "2027-01-31");
  const wrong = cleanCarePlan(data, { items: [item("w", "kine", { from: "2027-03-01", until: "2027-02-01" })], slots: [] });
  assert.ok(!wrong.ok && wrong.error === "J.D.: de begeleiding begint na de laatste dag.");
});

test("de klastitularis ziet de leerlingen van de eigen klas, ook in een groepje", () => {
  const plan: CarePlan = {
    items: [item("k", "kine"), item("g", "logo", { label: "Leesgroep", classIds: ["1b", "1a"] }), item("x", "kine", { label: "X.Y.", classIds: ["1b"] })],
    slots: [{ itemId: "k", day: 0, period: 1 }, { itemId: "g", day: 1, period: 2 }, { itemId: "x", day: 2, period: 0 }],
    away: [{ id: "a", label: "J.D.", classId: "1a", slots: [{ day: 3, period: 0 }] }, { id: "b", label: "X.Y.", classId: "1b", slots: [{ day: 3, period: 0 }] }],
  };
  const mine = onlyClasses(plan, ["1a"]);
  assert.deepEqual(mine.items.map((i) => i.id), ["k", "g"]);
  assert.deepEqual(mine.slots.map((s) => s.itemId), ["k", "g"]);
  assert.deepEqual(mine.away?.map((a) => a.id), ["a"]);
  assert.deepEqual(onlyClasses(plan, []), { items: [], slots: [] });
  const data = { classes: [{ id: "1a", name: "1A", size: 20, titular_id: "an" }, { id: "1b", name: "1B", size: 20, titular_id: "an" }, { id: "2a", name: "2A", size: 20 }] };
  assert.deepEqual(titularClassIds(data, "an"), ["1a", "1b"]);
  assert.deepEqual(titularClassIds(data, "bert"), []);
  assert.deepEqual(titularClassIds(data, null), []);
});

test("alles inplannen bij veel begeleidingen: geen uur dat botst (begeleider, leerling of lokaal)", () => {
  const data = school();
  data.grid = { ...data.grid, days: ["ma", "di", "wo", "do", "vr"], periods: ["1", "2", "3", "4", "5", "6"], lunch_after: 2 };
  data.teachers.push({ id: "ergo", name: "Els", unavailable: [], wishes: [], role: "therapeut" } as SchoolData["teachers"][number]);
  data.rooms.push({ id: "kl", name: "Kinelokaal", type: "klas", capacity: 4 } as SchoolData["rooms"][number]);
  const many: Placement[] = [];
  for (let day = 0; day < 5; day++) for (let period = 0; period < 6; period++) many.push({ lesson_id: ["wisk", "pav"][period % 2], day, period, room_id: "r" });
  const staff = ["kine", "logo", "ergo"];
  const items = Array.from({ length: 24 }, (_, i) =>
    item(`k${i}`, staff[i % 3], { label: `L${i % 9}.`, sessions: 1 + (i % 2), ...(i % 4 === 0 ? { roomId: "kl" } : {}), ...(i % 7 === 0 ? { pair: true } : {}) }),
  );
  const planned = planCare(data, many, { items, slots: [] });
  assert.ok(planned.slots.length > 20);
  assert.equal(careIssues(data, many, planned).slots.size, 0);
});
