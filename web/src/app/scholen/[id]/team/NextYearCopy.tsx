"use client";

import { useActionState } from "react";
import { copySchoolForNextYear } from "@/app/scholen/actions";

type Props = { organizationId: string; defaultName: string; yearLabel: string; members: number };

const field = "rounded-lg border border-rule bg-paper px-3 py-2 outline-none focus:border-ink";

/** Een kopie van de school om het rooster van volgend schooljaar voor te bereiden, terwijl dit rooster blijft gelden. */
export function NextYearCopy({ organizationId, defaultName, yearLabel, members }: Props) {
  const [result, copy, copying] = useActionState(copySchoolForNextYear.bind(null, organizationId), null);
  return (
    <section className="mt-8 rounded-xl bg-paper p-6" aria-labelledby="next-year-title" data-next-year>
      <h2 id="next-year-title" className="text-lg font-semibold">
        Volgend schooljaar voorbereiden
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Maak een kopie van de school voor {yearLabel}. Leerkrachten, klassen, lokalen, lesopdrachten, dagindeling en voorkeuren gaan
        mee, zodat je ze daar kan aanpassen en een nieuw rooster kan maken. Hier verandert niets: dit rooster, de vervangingen en de
        rest blijven gelden. De vrije dagen van dit schooljaar gaan niet mee.
      </p>
      <form action={copy} className="mt-4 flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Naam van de kopie
          <input name="name" required minLength={2} maxLength={80} defaultValue={defaultName} className={`${field} w-96 max-w-full font-normal`} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="holidays" defaultChecked />
          De Vlaamse schoolvakanties van {yearLabel} erin zetten
        </label>
        {members > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="team" defaultChecked />
            Ook het team ({members === 1 ? "1 collega" : `${members} collega's`}) met dezelfde rol
          </label>
        )}
        <div>
          <button type="submit" disabled={copying} className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80">
            {copying ? "Bezig…" : "Kopie maken"}
          </button>
        </div>
        {result && !result.ok && (
          <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
            {result.error}
          </p>
        )}
      </form>
    </section>
  );
}
