"use client";

import { useActionState } from "react";
import { createSchool } from "./actions";

export function CreateSchoolForm() {
  const [state, action, pending] = useActionState(createSchool, null);
  return (
    <form action={action} className="mt-5 flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Naam van de school
        <input
          name="name"
          required
          minLength={2}
          placeholder="Sint-Jozefscollege"
          className="rounded-lg border border-rule px-3 py-2 font-normal outline-none focus:border-ink"
        />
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
      <label className="-mt-2 ml-6 flex flex-col gap-1 text-sm">
        <span className="text-ink-soft">Welke demoschool</span>
        <select name="demoKind" defaultValue="secundair" className="rounded-lg border border-rule bg-paper px-3 py-2 outline-none focus:border-ink">
          <option value="secundair">Secundair, 1ste graad (4 klassen)</option>
          <option value="buso">Buitengewoon secundair, OV3 (4 klassen, ateliers en stage)</option>
        </select>
      </label>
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
