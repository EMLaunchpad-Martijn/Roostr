import assert from "node:assert/strict";
import { test } from "node:test";
import { can, invitableRoles, isAdmin } from "./permissions";

test("beheerder en roostermaker mogen berekenen en publiceren", () => {
  for (const role of ["beheerder", "roostermaker"]) {
    assert.ok(can(role, "rooster", "berekenen"));
    assert.ok(can(role, "rooster", "publiceren"));
    assert.ok(can(role, "gegevens", "bewerken"));
  }
});

test("directie mag publiceren maar niet berekenen of gegevens bewerken", () => {
  assert.ok(can("directie", "rooster", "publiceren"));
  assert.ok(!can("directie", "rooster", "berekenen"));
  assert.ok(!can("directie", "gegevens", "bewerken"));
});

test("leerkracht mag alleen lezen", () => {
  assert.ok(can("leerkracht", "rooster", "lezen"));
  assert.ok(!can("leerkracht", "rooster", "berekenen"));
  assert.ok(!can("leerkracht", "rooster", "publiceren"));
  assert.ok(!can("leerkracht", "gegevens", "bewerken"));
});

test("onbekende of ontbrekende rol mag niets", () => {
  assert.ok(!can(undefined, "rooster", "lezen"));
  assert.ok(!can("member", "rooster", "lezen"));
  assert.ok(!can("owner", "rooster", "publiceren"));
});

test("alleen een beheerder mag beheerders uitnodigen", () => {
  assert.ok(isAdmin("beheerder"));
  assert.ok(!isAdmin("roostermaker"));
  assert.ok(invitableRoles("beheerder").includes("beheerder"));
  assert.ok(!invitableRoles("roostermaker").includes("beheerder"));
  assert.deepEqual(invitableRoles("directie"), []);
  assert.deepEqual(invitableRoles("leerkracht"), []);
});
