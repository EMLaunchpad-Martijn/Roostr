"use client";

import { useActionState } from "react";
import type { AccountExit } from "@/lib/account";
import { exitBlockMessage } from "@/lib/account";
import { changeName, changePassword, deleteAccount, type AccountResult } from "./actions";

const field = "rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink";
const label = "flex flex-col gap-1.5 text-sm font-medium";
const primary = "self-start rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80";

function Outcome({ state }: { state: AccountResult | null }) {
  if (!state) return null;
  return state.ok ? (
    <p role="status" className="text-sm text-good">
      {state.message}
    </p>
  ) : (
    <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
      {state.error}
    </p>
  );
}

export function NameForm({ name, email }: { name: string; email: string }) {
  const [state, action, pending] = useActionState(changeName, null);
  return (
    <form action={action} className="mt-4 flex max-w-md flex-col gap-4">
      <label className={label}>
        Naam
        <input name="name" required minLength={2} maxLength={80} defaultValue={name} autoComplete="name" className={field} />
      </label>
      <div className="text-sm">
        <span className="font-medium">E-mailadres</span>
        <p className="mt-1 text-ink-soft">{email}</p>
      </div>
      <Outcome state={state} />
      <button type="submit" disabled={pending} className={primary}>
        {pending ? "Bezig…" : "Naam bewaren"}
      </button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, null);
  return (
    <form action={action} className="mt-4 flex max-w-md flex-col gap-4">
      <label className={label}>
        Huidig wachtwoord
        <input name="current" type="password" required autoComplete="current-password" className={field} />
      </label>
      <label className={label}>
        Nieuw wachtwoord
        <input name="next" type="password" required minLength={8} autoComplete="new-password" className={field} />
        <span className="font-normal text-ink-soft">Minstens 8 tekens.</span>
      </label>
      <Outcome state={state} />
      <button type="submit" disabled={pending} className={primary}>
        {pending ? "Bezig…" : "Wachtwoord wijzigen"}
      </button>
    </form>
  );
}

export function DeleteAccountForm({ exit, withPassword }: { exit: AccountExit; withPassword: boolean }) {
  const [state, action, pending] = useActionState(deleteAccount, null);
  const blocked = exit.blocked.length > 0;
  return (
    <form action={action} className="mt-4 flex max-w-prose flex-col gap-4 text-sm" data-delete-account>
      <p className="leading-relaxed">
        Je naam, e-mailadres, wachtwoord en aanmeldingen verdwijnen. Roosters en opmerkingen die je in een school
        maakte, blijven bij die school staan, zonder je naam. Dit kan je niet ongedaan maken.
      </p>
      {(exit.removed.length > 0 || exit.left.length > 0 || blocked) && (
        <ul className="flex flex-col gap-1.5" data-exit>
          {exit.removed.map((m) => (
            <li key={m.schoolId}>
              <span className="font-medium">{m.schoolName}</span> wordt mee verwijderd: niemand anders werkt eraan mee.
            </li>
          ))}
          {exit.left.map((m) => (
            <li key={m.schoolId}>
              <span className="font-medium">{m.schoolName}</span> blijft bestaan voor je collega&apos;s.
            </li>
          ))}
          {exit.blocked.map((m) => (
            <li key={m.schoolId}>
              <span className="font-medium">{m.schoolName}</span> heeft geen andere beheerder.
            </li>
          ))}
        </ul>
      )}
      {blocked ? (
        <p role="alert" className="rounded-md bg-warn-bg px-3 py-2">
          {exitBlockMessage(exit.blocked)}
        </p>
      ) : (
        <>
          {withPassword ? (
            <label className={label}>
              Je wachtwoord
              <input name="password" type="password" required autoComplete="current-password" className={`${field} max-w-md`} />
            </label>
          ) : (
            <p className="text-ink-soft">Is het lang geleden dat je je aanmeldde, meld je dan eerst af en opnieuw aan.</p>
          )}
          <label className="flex items-start gap-2">
            <input type="checkbox" name="sure" required className="mt-1 accent-ink" />
            <span>Ik wil mijn account definitief verwijderen</span>
          </label>
          <Outcome state={state} />
          <button type="submit" disabled={pending} className="self-start rounded-lg bg-alarm px-5 py-2 font-medium text-paper disabled:opacity-80">
            {pending ? "Bezig…" : "Account verwijderen"}
          </button>
        </>
      )}
    </form>
  );
}
