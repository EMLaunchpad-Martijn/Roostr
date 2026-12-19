"use client";

import { useActionState, useState, useTransition } from "react";
import { deleteSchool, leaveSchool, renameSchool } from "@/app/scholen/school-actions";

type Props = {
  organizationId: string;
  schoolName: string;
  isAdmin: boolean;
  /** Kan dit lid de school verlaten (niet als enige beheerder of enige lid)? */
  canLeave: boolean;
  /** Collega's die de school na het verwijderen ook niet meer zien. */
  otherMembers: number;
};

const field = "rounded-lg border border-rule bg-paper px-3 py-2 outline-none focus:border-ink";
const alarm = "rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm";

/** De naam van de school, de school verlaten en (voor een beheerder) de school verwijderen. */
export function SchoolSettings({ organizationId, schoolName, isAdmin, canLeave, otherMembers }: Props) {
  const [renamed, rename, renaming] = useActionState(renameSchool.bind(null, organizationId), null);
  const [removed, remove, removing] = useActionState(deleteSchool.bind(null, organizationId), null);
  const [deleting, setDeleting] = useState(false);
  const [leaving, startLeaving] = useTransition();
  const [leaveError, setLeaveError] = useState<string | null>(null);

  function leave() {
    if (!window.confirm(`Wil je ${schoolName} verlaten? Je ziet de school en haar roosters daarna niet meer.`)) return;
    setLeaveError(null);
    startLeaving(async () => {
      const result = await leaveSchool(organizationId);
      if (result && !result.ok) setLeaveError(result.error);
    });
  }

  return (
    <section className="mt-8 rounded-xl bg-paper p-6" aria-labelledby="school-title">
      <h2 id="school-title" className="text-lg font-semibold">
        Deze school
      </h2>

      {isAdmin && (
        <form action={rename} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Naam van de school
            <input name="name" required minLength={2} maxLength={80} defaultValue={schoolName} className={`${field} w-80 max-w-full font-normal`} />
          </label>
          <button type="submit" disabled={renaming} className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80">
            {renaming ? "Bezig…" : "Naam bewaren"}
          </button>
          {renamed && (
            <p role={renamed.ok ? "status" : "alert"} className={renamed.ok ? "text-sm text-good" : alarm}>
              {renamed.ok ? renamed.message : renamed.error}
            </p>
          )}
        </form>
      )}

      <div className={`flex flex-col gap-3 text-sm ${isAdmin ? "mt-6 border-t border-rule pt-5" : "mt-3"}`}>
        {canLeave ? (
          <div>
            <button type="button" onClick={leave} disabled={leaving} className="font-medium underline underline-offset-2">
              {leaving ? "Bezig…" : "Deze school verlaten"}
            </button>
            <p className="mt-1 max-w-prose text-ink-soft">Je ziet de school en haar roosters daarna niet meer. Een beheerder kan je opnieuw uitnodigen.</p>
          </div>
        ) : (
          !isAdmin && <p className="text-ink-soft">Je werkt mee aan {schoolName}.</p>
        )}
        {leaveError && (
          <p role="alert" className={alarm}>
            {leaveError}
          </p>
        )}

        {isAdmin &&
          (deleting ? (
            <form action={remove} className="flex max-w-prose flex-col gap-3 rounded-lg p-4 shadow-[inset_0_0_0_1px_var(--color-alarm)]" data-delete-school>
              <p className="font-medium">{schoolName} verwijderen</p>
              <p className="leading-relaxed">
                Alle gegevens van de school verdwijnen: leerkrachten, klassen, lokalen, lesopdrachten, alle roosters en
                versies, opmerkingen, wensen en uitnodigingen.{" "}
                {otherMembers === 0
                  ? "Je account blijft bestaan."
                  : `Ook ${otherMembers === 1 ? "je collega ziet" : `je ${otherMembers} collega's zien`} de school niet meer; de accounts zelf blijven bestaan.`}{" "}
                Dit kan je niet ongedaan maken. Wil je de gegevens houden, download ze dan eerst als Excel bij Gegevens.
              </p>
              <label className="flex flex-col gap-1.5 font-medium">
                Typ de naam van de school om te bevestigen
                <input name="confirm" required autoComplete="off" className={`${field} font-normal`} />
              </label>
              {removed && !removed.ok && (
                <p role="alert" className={alarm}>
                  {removed.error}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-4">
                <button type="submit" disabled={removing} className="rounded-lg bg-alarm px-5 py-2 font-medium text-paper disabled:opacity-80">
                  {removing ? "Bezig…" : "School definitief verwijderen"}
                </button>
                <button type="button" onClick={() => setDeleting(false)} className="font-medium underline underline-offset-2">
                  Toch niet
                </button>
              </div>
            </form>
          ) : (
            <div>
              <button type="button" onClick={() => setDeleting(true)} className="font-medium text-alarm underline underline-offset-2">
                School verwijderen
              </button>
              <p className="mt-1 max-w-prose text-ink-soft">Verwijdert de school met al haar gegevens en roosters, voor iedereen.</p>
            </div>
          ))}
      </div>
    </section>
  );
}
