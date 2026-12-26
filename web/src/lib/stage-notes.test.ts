import assert from "node:assert/strict";
import { test } from "node:test";
import { stageChangeNotes } from "./stage-notes";
import type { StagePlacement, StagePlan } from "./stages";

const data = { classes: [{ id: "3vz", name: "3VZ", titular_id: "peeters" }, { id: "2vz", name: "2VZ", titular_id: null }] } as never;
const stage = (id: string, extra: Partial<StagePlacement> = {}): StagePlacement => ({
  id,
  label: "L.V.",
  classId: "3vz",
  place: "Bakkerij Smet",
  town: "Gent",
  start: "2027-01-11",
  end: "2027-03-26",
  weekdays: [3],
  mentorId: "wouters",
  visits: 2,
  length: 2,
  ...extra,
});
const today = "2027-01-04";

test("meldingen bij andere stages: de stagebegeleider, de bezoeken en de klastitularis, nooit initialen", () => {
  const empty: StagePlan = { placements: [], visits: [] };
  const added = stageChangeNotes(data, empty, { placements: [stage("s")], visits: [{ id: "v", placementId: "s", date: "2027-02-04", from: 2, to: 3, teacherId: "wouters" }] }, today);
  assert.equal(
    added.get("wouters"),
    "Je begeleidt voortaan de stage van een leerling uit 3VZ bij Bakkerij Smet in Gent, van maandag 11 januari 2027 tot en met vrijdag 26 maart 2027, elke donderdag. Stagebezoek erbij: donderdag 4 februari 2027, 3de tot 4de lesuur (Bakkerij Smet in Gent). Kijk bij Stages.",
  );
  assert.equal(added.get("peeters"), "Een leerling uit 3VZ gaat op stage bij Bakkerij Smet in Gent, van maandag 11 januari 2027 tot en met vrijdag 26 maart 2027, elke donderdag. Kijk bij Stages.");
  for (const text of added.values()) assert.ok(!text.includes("L.V."), text);

  const before: StagePlan = { placements: [stage("s")], visits: [{ id: "v", placementId: "s", date: "2027-02-04", from: 2, to: 3, teacherId: "wouters" }] };
  assert.equal(stageChangeNotes(data, before, before, today).size, 0);
  // Een andere begeleider: de oude en de nieuwe krijgen een melding; de titularis niet (de stage zelf blijft).
  const moved = stageChangeNotes(data, before, { ...before, placements: [stage("s", { mentorId: "goossens" })] }, today);
  assert.match(moved.get("goossens") ?? "", /^Je begeleidt voortaan de stage van een leerling uit 3VZ bij Bakkerij Smet/);
  assert.equal(moved.get("wouters"), "Je begeleidt de stage van een leerling uit 3VZ bij Bakkerij Smet in Gent niet meer. Kijk bij Stages.");
  assert.equal(moved.has("peeters"), false);
  // Een andere dag: begeleider en titularis.
  const day = stageChangeNotes(data, before, { ...before, placements: [stage("s", { weekdays: [1] })] }, today);
  assert.match(day.get("wouters") ?? "", /^De stage verandert: .*elke dinsdag\. Kijk bij Stages\.$/);
  assert.match(day.get("peeters") ?? "", /^De stage van een leerling uit 3VZ verandert: .*elke dinsdag\./);
  // Een bezoek verzet.
  const visit = stageChangeNotes(data, before, { ...before, visits: [{ id: "v", placementId: "s", date: "2027-02-11", from: 2, to: 3, teacherId: "wouters" }] }, today);
  assert.equal(visit.get("wouters"), "Stagebezoek erbij: donderdag 11 februari 2027, 3de tot 4de lesuur (Bakkerij Smet in Gent). Stagebezoek valt weg: donderdag 4 februari 2027, 3de tot 4de lesuur (Bakkerij Smet in Gent). Kijk bij Stages.");
  // Weg: begeleider en titularis.
  const removed = stageChangeNotes(data, before, empty, today);
  assert.match(removed.get("wouters") ?? "", /niet meer\. Stagebezoek valt weg: /);
  assert.equal(removed.get("peeters"), "De stage van een leerling uit 3VZ bij Bakkerij Smet in Gent valt weg. Kijk bij Stages.");
  // Een voorbije stage en voorbije bezoeken: geen melding.
  assert.equal(stageChangeNotes(data, before, empty, "2027-04-01").size, 0);
});
