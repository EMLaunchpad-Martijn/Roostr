"use client";

import { useActionState } from "react";
import { MAX_PERIODS, MIN_PERIODS } from "@/lib/new-school";
import { createSchool } from "./actions";

const field = "rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink";

export function CreateSchoolForm({ startYear }: { startYear: number }) {
  const [state, action, pending] = useActionState(createSchool, null);
  const periods = Array.from({ length: MAX_PERIODS - MIN_PERIODS + 1 }, (_, i) => MIN_PERIODS + i);
  return (
    <form action={action} className="group mt-5 flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Naam van de school
        <input name="name" required minLength={2} placeholder="Sint-Jozefscollege" className={field} />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="demo" className="mt-1 accent-ink" />
        <span>
          Begin met de gegevens van de demoschool
          <span className="block text-xs text-ink-soft">
            Om eerst rond te kijken. Laat dit uit als je meteen je eigen school invult: je begint dan met een lege
            school. Verzonnen gegevens wis je later bij Gegevens.
          </span>
        </span>
      </label>
      {/* Zonder state: wat er staat, hangt af van het vinkje (CSS), ook als iemand klikt voor de pagina helemaal geladen is. */}
      <label className="-mt-2 ml-6 hidden flex-col gap-1 text-sm group-has-[[name=demo]:checked]:flex">
        <span className="text-ink-soft">Welke demoschool</span>
        <select name="demoKind" defaultValue="secundair" className={field}>
          <option value="secundair">Secundair, 1ste graad (4 klassen)</option>
          <option value="buso">Buitengewoon secundair, OV3 (4 klassen, ateliers en stage)</option>
        </select>
      </label>
      <fieldset className="flex flex-col gap-3 rounded-lg bg-mist p-3 text-sm group-has-[[name=demo]:checked]:hidden" data-new-school-choices>
        <legend className="sr-only">Je eigen school</legend>
        <p className="text-ink-soft">Een paar dingen om meteen in te vullen. Alles kan je later aanpassen bij Gegevens.</p>
        <label className="flex flex-col gap-1 font-medium">
          Lesuren per dag
          <select name="periods" defaultValue="8" className={field}>
            {periods.map((n) => (
              <option key={n} value={n}>
                {n} lesuren{n === 8 ? " (van 8.25 tot 16.25)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="wednesday" defaultChecked className="accent-ink" />
          Geen les op woensdagnamiddag
        </label>
        <label className="flex flex-col gap-1 font-medium">
          Klassen, als je ze al kent
          <textarea name="classes" rows={2} placeholder="1A, 1B, 2A, 2B" className={field} />
          <span className="text-xs font-normal text-ink-soft">Gescheiden door komma&apos;s of elk op een eigen lijn.</span>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="rooms" defaultChecked className="accent-ink" />
          Elke klas een eigen klaslokaal
        </label>
        <label className="flex flex-col gap-1 font-medium">
          Vlaamse schoolvakanties
          <select name="holidays" defaultValue={String(startYear)} className={field}>
            <option value={startYear}>
              Schooljaar {startYear}-{startYear + 1}
            </option>
            <option value={startYear + 1}>
              Schooljaar {startYear + 1}-{startYear + 2}
            </option>
            <option value="0">Nog geen vakanties</option>
          </select>
        </label>
      </fieldset>
      {state && !state.ok && (
        <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80"
      >
        {pending ? "Bezig…" : "School aanmaken"}
      </button>
    </form>
  );
}
