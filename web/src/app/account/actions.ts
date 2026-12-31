"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { accountExit, exitBlockMessage } from "@/lib/account";
import { auth } from "@/lib/auth";
import { dutchError } from "@/lib/errors";
import { deleteOwnSession, hasPassword, listExitMemberships } from "@/lib/server/account";
import { requireSession } from "@/lib/server/session";

export type AccountResult = { ok: true; message?: string } | { ok: false; error: string };

function errorMessage(e: unknown, fallback: string) {
  const body = e && typeof e === "object" && "body" in e ? (e as { body?: { code?: string } }).body : undefined;
  return dutchError(body?.code, fallback);
}

export async function changeName(_prev: AccountResult | null, form: FormData): Promise<AccountResult> {
  await requireSession("/account");
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) return { ok: false, error: "Vul je naam in, minstens 2 tekens." };
  if (name.length > 80) return { ok: false, error: "Kies een naam van hoogstens 80 tekens." };
  try {
    await auth.api.updateUser({ headers: await headers(), body: { name } });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "Je naam kon niet aangepast worden.") };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Je naam is aangepast." };
}

export async function changePassword(_prev: AccountResult | null, form: FormData): Promise<AccountResult> {
  await requireSession("/account");
  const currentPassword = String(form.get("current") ?? "");
  const newPassword = String(form.get("next") ?? "");
  if (!currentPassword) return { ok: false, error: "Vul je huidige wachtwoord in." };
  if (newPassword.length < 8) return { ok: false, error: "Kies een wachtwoord van minstens 8 tekens." };
  if (newPassword === currentPassword) return { ok: false, error: "Het nieuwe wachtwoord is hetzelfde als het huidige." };
  const h = await headers();
  try {
    await auth.api.changePassword({ headers: h, body: { currentPassword, newPassword } });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "Je wachtwoord kon niet aangepast worden.") };
  }
  try {
    // Andere toestellen worden afgemeld: wie het oude wachtwoord kende, is zo ook buiten. Deze
    // aanmelding blijft dezelfde, zodat je op deze pagina kan verder werken.
    await auth.api.revokeOtherSessions({ headers: h });
  } catch (e) {
    console.error("Andere aanmeldingen afmelden lukte niet:", e);
    return { ok: true, message: "Je wachtwoord is aangepast. Meld je op andere toestellen zelf af." };
  }
  return { ok: true, message: "Je wachtwoord is aangepast. Op andere toestellen ben je afgemeld." };
}

export async function deleteAccount(_prev: AccountResult | null, form: FormData): Promise<AccountResult> {
  const session = await requireSession("/account");
  if (form.get("sure") !== "on") return { ok: false, error: "Vink aan dat je je account wil verwijderen." };
  const exit = accountExit(await listExitMemberships(session.user.id));
  if (exit.blocked.length > 0) return { ok: false, error: exitBlockMessage(exit.blocked) };
  const password = String(form.get("password") ?? "");
  const needsPassword = await hasPassword(session.user.id);
  if (needsPassword && !password) return { ok: false, error: "Vul je wachtwoord in om je account te verwijderen." };
  try {
    await auth.api.deleteUser({ headers: await headers(), body: needsPassword ? { password } : {} });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "Je account kon niet verwijderd worden.") };
  }
  redirect("/account/verwijderd");
}

/** Meldt een ander toestel af, bv. een computer op school waar je vergat af te melden. */
export async function signOutDevice(sessionId: string): Promise<AccountResult> {
  const current = await requireSession("/account");
  const ok = await deleteOwnSession(current.user.id, String(sessionId), current.session.id);
  revalidatePath("/account");
  return ok ? { ok: true, message: "Dat toestel is afgemeld." } : { ok: false, error: "Die aanmelding bestaat niet meer." };
}

export async function signOutOtherDevices(): Promise<AccountResult> {
  await requireSession("/account");
  try {
    await auth.api.revokeOtherSessions({ headers: await headers() });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "Afmelden op de andere toestellen lukte niet.") };
  }
  revalidatePath("/account");
  return { ok: true, message: "Op alle andere toestellen ben je afgemeld." };
}
