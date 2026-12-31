"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setRequireApproval } from "@/app/scholen/approval-actions";

type Props = { organizationId: string; value: boolean; isAdmin: boolean; approvers: string[] };

/** Moet de directie een rooster goedkeuren voor het gepubliceerd wordt? Alleen een beheerder stelt dit in. */
export function ApprovalSetting({ organizationId, value, isAdmin, approvers }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(value);
  const [error, setError] = useState<string | null>(null);

  function change(next: boolean) {
    setChecked(next);
    setError(null);
    start(async () => {
      const result = await setRequireApproval(organizationId, next);
      if (!result.ok) {
        setChecked(!next);
        setError(result.error);
      } else router.refresh();
    });
  }

  return (
    <section className="mt-8 rounded-xl bg-paper p-6" aria-labelledby="approval-title">
      <h2 id="approval-title" className="text-lg font-semibold">
        Goedkeuring
      </h2>
      <label className="mt-3 flex items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          disabled={!isAdmin || pending}
          onChange={(e) => change(e.target.checked)}
          className="mt-1 size-4 accent-ink"
        />
        <span>
          <span className="font-medium">Een rooster moet goedgekeurd zijn voor het gepubliceerd wordt</span>
          <span className="mt-1 block max-w-prose text-sm leading-relaxed text-ink-soft">
            De roostermaker legt een bewaarde versie voor. De directie of een beheerder bekijkt ze, schrijft er
            opmerkingen bij en keurt ze goed of af. Pas daarna kan de versie gepubliceerd worden. Staat dit uit, dan
            kan goedkeuring vragen nog altijd, maar het is niet verplicht.
          </span>
          <span className="mt-2 block text-sm text-ink-soft">
            {approvers.length === 1 ? "Kan goedkeuren: " : "Kunnen goedkeuren: "}
            {approvers.join(", ")}.{!isAdmin && " Alleen een beheerder kan deze instelling wijzigen."}
          </span>
        </span>
      </label>
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
          {error}
        </p>
      )}
    </section>
  );
}
