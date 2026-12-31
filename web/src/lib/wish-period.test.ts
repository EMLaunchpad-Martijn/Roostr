import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cleanWishPeriod,
  dayName,
  dayOf,
  daysLeft,
  inWishPeriod,
  progressLine,
  wishPeriodForPlanner,
  wishPeriodForTeacher,
  wishPeriodOnPaper,
  wishPeriodRefusal,
  wishPeriodState,
  wishProgress,
} from "./wish-period";

const period = { from: "2027-05-03", until: "2027-05-14" };

test("de dag van een tijdstip volgt de klok in België, niet UTC", () => {
  // 23.30 uur in Brussel (zomertijd) is nog dezelfde dag, ook al is het in UTC 21.30 uur.
  assert.equal(dayOf(new Date("2027-05-14T21:30:00Z")), "2027-05-14");
  // 00.30 uur in Brussel is al de volgende dag, terwijl UTC nog op de vorige staat.
  assert.equal(dayOf(new Date("2027-05-14T22:30:00Z")), "2027-05-15");
  // In de winter loopt Brussel maar één uur voor.
  assert.equal(dayOf(new Date("2027-01-10T22:30:00Z")), "2027-01-10");
  assert.equal(dayOf(new Date("2027-01-10T23:30:00Z")), "2027-01-11");
});

test("een periode heeft een eerste en een laatste dag die bestaan en in volgorde staan", () => {
  assert.deepEqual(cleanWishPeriod(null), { ok: true, value: null });
  assert.deepEqual(cleanWishPeriod({ from: "", until: "" }), { ok: true, value: null });
  assert.deepEqual(cleanWishPeriod({ from: " 2027-05-03 ", until: "2027-05-14" }), { ok: true, value: period });
  assert.deepEqual(cleanWishPeriod({ from: "2027-05-03", until: "2027-05-03" }), { ok: true, value: { from: "2027-05-03", until: "2027-05-03" } });
  assert.deepEqual(cleanWishPeriod({ from: "2027-05-03", until: "" }), { ok: false, error: "Kies een eerste en een laatste dag." });
  assert.deepEqual(cleanWishPeriod({ from: "2027-05-14", until: "2027-05-03" }), { ok: false, error: "De laatste dag ligt voor de eerste dag." });
  assert.deepEqual(cleanWishPeriod({ from: "2027-02-30", until: "2027-03-03" }), { ok: false, error: "Die datum bestaat niet." });
  assert.deepEqual(cleanWishPeriod({ from: "3 mei", until: "14 mei" }), { ok: false, error: "Die datum bestaat niet." });
  assert.deepEqual(cleanWishPeriod("morgen"), { ok: false, error: "De periode kon niet gelezen worden." });
});

test("de periode is open van de eerste tot en met de laatste dag", () => {
  assert.equal(wishPeriodState(null, "2027-05-01"), "altijd");
  assert.equal(wishPeriodState(period, "2027-05-02"), "nog_niet");
  assert.equal(wishPeriodState(period, "2027-05-03"), "open");
  assert.equal(wishPeriodState(period, "2027-05-14"), "open");
  assert.equal(wishPeriodState(period, "2027-05-15"), "voorbij");
  assert.equal(daysLeft(period, "2027-05-14"), 0);
  assert.equal(daysLeft(period, "2027-05-10"), 4);
});

test("een leerkracht leest wanneer het kan en hoelang nog", () => {
  assert.equal(wishPeriodForTeacher(null, "2027-05-01"), null);
  assert.equal(wishPeriodForTeacher(period, "2027-04-20"), "Je kan wensen doorgeven vanaf maandag 3 mei, tot en met vrijdag 14 mei.");
  assert.equal(wishPeriodForTeacher(period, "2027-05-03"), "Je kan wensen doorgeven tot en met vrijdag 14 mei.");
  assert.equal(wishPeriodForTeacher(period, "2027-05-10"), "Je kan wensen doorgeven tot en met vrijdag 14 mei. Nog 4 dagen.");
  assert.equal(wishPeriodForTeacher(period, "2027-05-13"), "Je kan wensen doorgeven tot en met vrijdag 14 mei. Morgen is de laatste dag.");
  assert.equal(wishPeriodForTeacher(period, "2027-05-14"), "Je kan wensen doorgeven tot en met vrijdag 14 mei. Vandaag is de laatste dag.");
  assert.equal(
    wishPeriodForTeacher(period, "2027-05-20"),
    "Wensen doorgeven kon tot en met vrijdag 14 mei. Spreek de roostermaker aan als er toch nog iets moet veranderen.",
  );
  // Een ander jaar dan vandaag: het jaar staat erbij.
  assert.equal(dayName("2027-01-04", "2026-12-17"), "maandag 4 januari 2027");
});

test("buiten de periode krijgt een leerkracht te lezen waarom het niet kan", () => {
  assert.equal(wishPeriodRefusal(null, "2027-05-01"), null);
  assert.equal(wishPeriodRefusal(period, "2027-05-05"), null);
  assert.equal(wishPeriodRefusal(period, "2027-05-01"), "Wensen doorgeven kan vanaf maandag 3 mei.");
  assert.match(wishPeriodRefusal(period, "2027-06-01") ?? "", /^Wensen doorgeven kon tot en met vrijdag 14 mei\./);
});

test("de roostermaker leest de stand van de periode", () => {
  assert.equal(wishPeriodForPlanner(null, "2027-05-01"), "Er is geen vaste periode: leerkrachten kunnen altijd wensen doorgeven.");
  assert.equal(wishPeriodForPlanner(period, "2027-05-01"), "Leerkrachten kunnen wensen doorgeven vanaf maandag 3 mei, tot en met vrijdag 14 mei.");
  assert.equal(wishPeriodForPlanner(period, "2027-05-12"), "Leerkrachten kunnen nu wensen doorgeven, tot en met vrijdag 14 mei. Nog 2 dagen.");
  assert.equal(wishPeriodForPlanner(period, "2027-05-15"), "De periode liep tot en met vrijdag 14 mei. Leerkrachten kunnen nu geen wensen meer doorgeven.");
});

test("wie gaf in deze periode al wensen door en wie nog niet", () => {
  const linked = [
    { teacherId: "peeters", name: "Mevr. Peeters" },
    { teacherId: "janssens", name: "Dhr. Janssens" },
    { teacherId: "maes", name: "Mevr. Maes" },
  ];
  const requests = [
    { teacherId: "peeters", createdAt: new Date("2027-05-04T08:00:00Z") },
    // Van voor de periode: telt niet mee.
    { teacherId: "janssens", createdAt: new Date("2027-03-01T08:00:00Z") },
    // Iemand die intussen niet meer gekoppeld is: telt niet mee.
    { teacherId: "weg", createdAt: new Date("2027-05-04T08:00:00Z") },
  ];
  assert.equal(inWishPeriod(period, requests[0].createdAt), true);
  assert.equal(inWishPeriod(period, requests[1].createdAt), false);
  const progress = wishProgress(period, linked, requests);
  assert.deepEqual(progress, { linked: 3, sent: ["Mevr. Peeters"], missing: ["Dhr. Janssens", "Mevr. Maes"] });
  assert.equal(progressLine(progress, period), "1 van de 3 leerkrachten met een account of wenslink gaven in deze periode wensen door.");

  // Zonder periode telt alles wat ooit doorgegeven is.
  assert.deepEqual(wishProgress(null, linked, requests).missing, ["Mevr. Maes"]);
  assert.equal(progressLine(wishProgress(null, linked.slice(0, 2), requests), null), "Alle 2 leerkrachten met een account of wenslink gaven wensen door.");
  assert.equal(progressLine(wishProgress(period, [], requests), period), "Er is nog geen leerkracht aan een account gekoppeld en niemand heeft een wenslink, dus niemand kan zelf wensen doorgeven.");
  assert.equal(progressLine(wishProgress(period, linked.slice(0, 1), requests), period), "De enige leerkracht met een account of wenslink gaf in deze periode wensen door.");
  assert.equal(progressLine(wishProgress(period, linked.slice(1, 2), requests), period), "De enige leerkracht met een account of wenslink gaf in deze periode nog geen wensen door.");
});

test("op papier staat de periode zonder aftellen, en niets als ze voorbij is", () => {
  assert.equal(wishPeriodOnPaper(null, "2027-05-01"), null);
  assert.equal(wishPeriodOnPaper(period, "2027-04-20"), "Wensen doorgeven kan vanaf maandag 3 mei, tot en met vrijdag 14 mei.");
  assert.equal(wishPeriodOnPaper(period, "2027-05-13"), "Wensen doorgeven kan tot en met vrijdag 14 mei.");
  assert.equal(wishPeriodOnPaper(period, "2027-05-15"), null);
});
