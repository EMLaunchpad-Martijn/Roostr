import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTeamList } from "./team-list";

const teachers = [
  { id: "peeters", name: "Mevr. Peeters" },
  { id: "janssens", name: "Dhr. Janssens" },
  { id: "maes", name: "Mevr. Maes" },
];

test("een gebruikerslijst met kopregel: voornaam en naam samen, leerlingen en ouders overgeslagen", () => {
  const text = [
    "Voornaam\tNaam\tBasisrol\tE-mail",
    "Katrien\tPeeters\tLeerkracht\tKatrien.Peeters@school.be",
    "Jonas\tDe Vos\tLeerling\tjonas@school.be",
    "Tom\tJanssens\tLeerkracht\ttom.janssens@school.be",
    "Lien\tClaes\tOuder\tlien@example.com",
  ].join("\n");
  const list = parseTeamList(text, teachers);
  assert.deepEqual(
    list.rows.map((r) => [r.line, r.name, r.email, r.teacherId]),
    [
      [2, "Katrien Peeters", "katrien.peeters@school.be", "peeters"],
      [4, "Tom Janssens", "tom.janssens@school.be", "janssens"],
    ],
  );
  assert.equal(list.notStaff, 2);
  assert.deepEqual(list.skipped, []);
});

test("zonder kopregel: de cel met een @ is het adres, de rest de naam", () => {
  const list = parseTeamList("An Maes; an.maes@school.be\nNieuwe Collega; nieuw@school.be\nZonder Adres", teachers);
  assert.deepEqual(
    list.rows.map((r) => [r.name, r.email, r.teacherId]),
    [
      ["An Maes", "an.maes@school.be", "maes"],
      ["Nieuwe Collega", "nieuw@school.be", null],
    ],
  );
  assert.deepEqual(list.skipped, [{ line: 3, reason: "Zonder Adres: geen e-mailadres" }]);
});

test("een adres als Naam <adres> en dubbele adressen", () => {
  const list = parseTeamList('"Katrien Peeters <k.peeters@school.be>"\nk.peeters@school.be', teachers);
  assert.equal(list.rows.length, 1);
  assert.equal(list.rows[0].name, "Katrien Peeters");
  assert.equal(list.rows[0].teacherId, "peeters");
  assert.deepEqual(list.skipped, [{ line: 2, reason: "k.peeters@school.be staat er al" }]);
});

test("twee namen die bij dezelfde leerkracht passen: alleen de eerste wordt gekoppeld", () => {
  const list = parseTeamList("Katrien Peeters\tk@school.be\nKarel Peeters\tkarel@school.be", teachers);
  assert.deepEqual(
    list.rows.map((r) => r.teacherId),
    ["peeters", null],
  );
});
