import assert from "node:assert/strict";
import { test } from "node:test";
import { authErrorMessage, dutchError, rateLimitMessage } from "./errors";

test("te veel pogingen krijgt een eigen uitleg, andere fouten hun vertaling", () => {
  assert.equal(authErrorMessage({ status: 429 }, "Aanmelden lukte niet."), rateLimitMessage);
  assert.equal(authErrorMessage({ status: 401, code: "INVALID_EMAIL_OR_PASSWORD" }, "x"), "Dat e-mailadres of wachtwoord klopt niet.");
  assert.equal(authErrorMessage(null, "Aanmelden lukte niet."), "Aanmelden lukte niet.");
  assert.match(authErrorMessage({ status: 429, code: "ACCOUNT_TEMPORARILY_LOCKED" }, "x"), /kwartier geblokkeerd/, "een geblokkeerd account is geen netwerkprobleem");
  assert.equal(dutchError("ONBEKEND", "terugval"), "terugval");
});
