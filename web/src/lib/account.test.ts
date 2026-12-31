import assert from "node:assert/strict";
import { test } from "node:test";
import { accountExit, canLeave, exitBlockMessage, type ExitMembership } from "./account";

const school = (schoolName: string, over: Partial<ExitMembership>): ExitMembership => ({
  schoolId: schoolName.toLowerCase(),
  schoolName,
  admin: false,
  otherMembers: 0,
  otherAdmins: 0,
  ...over,
});

test("een account verwijderen: wat er met elke school gebeurt", () => {
  const alone = school("Proefschool", { admin: true });
  const soleAdmin = school("Atheneum", { admin: true, otherMembers: 3 });
  const coAdmin = school("College", { admin: true, otherMembers: 4, otherAdmins: 1 });
  const teacher = school("Lyceum", { otherMembers: 12, otherAdmins: 2 });
  const exit = accountExit([alone, soleAdmin, coAdmin, teacher]);
  assert.deepEqual(exit.removed, [alone]);
  assert.deepEqual(exit.blocked, [soleAdmin]);
  assert.deepEqual(exit.left, [coAdmin, teacher]);
  assert.match(exitBlockMessage(exit.blocked), /enige beheerder van Atheneum\. Maak eerst een collega beheerder/);
  assert.match(exitBlockMessage([soleAdmin, school("Instituut", { admin: true, otherMembers: 1 })]), /Atheneum en Instituut\. Maak in elke school/);
  assert.equal(exitBlockMessage([]), "");
  assert.deepEqual(accountExit([]), { blocked: [], removed: [], left: [] });
});

test("een school verlaten kan niet als enige beheerder of als enige lid", () => {
  assert.equal(canLeave({ admin: false, otherMembers: 5, otherAdmins: 1 }), true);
  assert.equal(canLeave({ admin: true, otherMembers: 5, otherAdmins: 1 }), true);
  assert.equal(canLeave({ admin: true, otherMembers: 5, otherAdmins: 0 }), false);
  assert.equal(canLeave({ admin: true, otherMembers: 0, otherAdmins: 0 }), false);
});
