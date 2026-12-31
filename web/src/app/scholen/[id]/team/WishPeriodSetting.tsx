"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { remindWishes, setWishPeriod } from "@/app/scholen/wish-actions";
import { progressLine, wishPeriodForPlanner, wishPeriodState, type WishPeriod, type WishProgress } from "@/lib/wish-period";

type Props = {
  organizationId: string;
  period: WishPeriod | null;
  // Vandaag op school, als "2027-05-03".
  today: string;
  progress: WishProgress;
  // Kan Roostr de leerkrachten zelf een mail sturen?
  mailEnabled: boolean;
};

const people = (count: number) => (count === 1 ? "1 leerkracht krijgt" : `${count} leerkrachten krijgen`);

/** De roostermaker kiest in welke periode leerkrachten wensen doorgeven, en ziet wie dat al deed. */
export function WishPeriodSetting({ organizationId, period, today, progress, mailEnabled }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [from, setFrom] = useState(period?.from ?? "");
  const [until, setUntil] = useState(period?.until ?? "");
  const [notify, setNotify] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const state = wishPeriodState(period, today);
  const changed = from !== (period?.from ?? "") || until !== (period?.until ?? "");

  function run(action: () => Promise<{ ok: true; mailed?: number } | { ok: false; error: string }>, message: (mailed: number) => string) {
    setError(null);
    setDone(null);
    start(async () => {
      const result = await action();
      if (!result.ok) setError(result.error);
      else {
        setDone(message(result.mailed ?? 0));
        setNotify(false);
        router.refresh();
      }
    });
  }

  const save = () =>
    run(
      () => setWishPeriod(organizationId, { from, until }, notify),
      (mailed) => (mailed > 0 ? `De periode is bewaard. ${people(mailed)} een mail.` : "De periode is bewaard."),
    );
  const remove = () =>
    run(
      () => setWishPeriod(organizationId, null),
      () => {
        setFrom("");
        setUntil("");
        return "Er is geen vaste periode meer: leerkrachten kunnen altijd wensen doorgeven.";
      },
    );
  const remind = () => run(() => remindWishes(organizationId), (mailed) => `${people(mailed)} een herinnering.`);

  const field = "rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink";

  return (
    <section id="wensen" className="mt-8 scroll-mt-6 rounded-xl bg-paper p-6" aria-labelledby="wish-period-title" data-wish-period-setting>
      <h2 id="wish-period-title" className="text-lg font-semibold">
        Wensen van leerkrachten
      </h2>
      <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-soft">
        Leerkrachten met een account of een wenslink (hieronder) duiden zelf aan wanneer ze niet kunnen of liever geen les hebben. Kies je een
        periode, dan kan dat alleen op die dagen. Zo weet je wanneer alles binnen is voor je het rooster maakt.
      </p>
      <p className="mt-4 font-medium" data-wish-period-state={state}>
        {wishPeriodForPlanner(period, today)}
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Eerste dag
          <input type="date" value={from} max={until || undefined} onChange={(e) => setFrom(e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Laatste dag
          <input type="date" value={until} min={from || undefined} onChange={(e) => setUntil(e.target.value)} className={field} />
        </label>
        <button
          type="button"
          disabled={pending || !from || !until || (!changed && !notify)}
          onClick={save}
          className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60"
        >
          Periode bewaren
        </button>
        {period && (
          <button type="button" disabled={pending} onClick={remove} className="px-1 py-2 text-sm font-medium underline underline-offset-2 disabled:opacity-60">
            Periode weghalen
          </button>
        )}
      </div>
      {mailEnabled ? (
        <label className="mt-3 flex items-center gap-2.5 text-sm">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="size-4 accent-ink" />
          Verwittig de leerkrachten met een account per e-mail
        </label>
      ) : (
        <p className="mt-3 max-w-prose text-sm text-ink-soft">
          Deze server verstuurt geen e-mail. Laat de leerkrachten zelf weten wanneer ze wensen kunnen doorgeven.
        </p>
      )}

      <div className="mt-5 border-t border-rule pt-4 text-sm" data-wish-progress={`${progress.sent.length}/${progress.linked}`}>
        <p>{progressLine(progress, period)}</p>
        {progress.linked > 1 && progress.missing.length > 0 && <p className="mt-1 text-ink-soft">Nog niet: {progress.missing.join(", ")}.</p>}
        {mailEnabled && state === "open" && progress.missing.length > 0 && (
          <button type="button" disabled={pending} onClick={remind} className="mt-3 rounded-lg px-4 py-2 font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] disabled:opacity-60">
            Herinnering sturen
          </button>
        )}
      </div>

      {done && (
        <p role="status" className="mt-3 rounded-md bg-mist px-3 py-2 text-sm">
          {done}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
          {error}
        </p>
      )}
    </section>
  );
}
