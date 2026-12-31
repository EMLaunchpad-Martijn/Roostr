"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { answerSwap, requestSwap, undoSwap, withdrawSwap } from "@/app/scholen/swap-actions";
import { longDate } from "@/lib/holidays";
import { swapStatusLabels, type SwapView } from "@/lib/lesson-swaps";

/** Een ruil die deze leerkracht op deze dag kan vragen, met de teksten om te tonen. */
export type SwapChoice = {
  lessonId: string;
  period: number;
  otherLessonId: string;
  otherPeriod: number;
  // "Frans 1A, 2de lesuur"
  mine: string;
  // "Nederlands van Cas, 4de lesuur"
  theirs: string;
};

type Props = {
  organizationId: string;
  date: string;
  choices: SwapChoice[];
  swaps: SwapView[];
};

const button = "rounded-lg px-3 py-1.5 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] disabled:opacity-60";

/** Lesuren ruilen op Mijn dag: vragen aan een collega, vragen beantwoorden, en wat al geruild is. */
export function SwapPanel({ organizationId, date, choices, swaps }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (choices.length === 0 && swaps.length === 0) return null;

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    startTransition(async () => {
      const result = await action();
      setMessage(result.ok ? { ok: true, text: done } : { ok: false, text: result.error });
      if (result.ok) {
        setOpen(false);
        router.refresh();
      }
    });

  const mine = [...new Set(choices.map((c) => c.mine))];

  return (
    <section className="mt-4 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="swaps-title" data-swaps>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="swaps-title" className="text-lg font-semibold">
          Lesuren ruilen
        </h2>
        {choices.length > 0 && !open && (
          <button type="button" className={button} onClick={() => setOpen(true)}>
            Een lesuur ruilen
          </button>
        )}
      </div>

      {swaps.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {swaps.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-mist px-4 py-3 text-sm" data-swap={s.status} data-incoming={s.incoming || undefined}>
              <span className="max-w-prose">
                {s.incoming ? `${s.otherName} vraagt om te ruilen` : `Gevraagd aan ${s.otherName}`}
                {s.date !== date ? (
                  <>
                    {" op "}
                    <Link href={`?datum=${s.date}`} className="underline">
                      {longDate(s.date)}
                    </Link>
                  </>
                ) : null}
                : {s.text}. <span className="font-medium">{swapStatusLabels[s.status]}</span>
              </span>
              <span className="flex flex-wrap gap-2">
                {s.status === "gevraagd" && s.incoming && (
                  <>
                    <button type="button" className={`${button} bg-ink text-paper`} disabled={pending} onClick={() => run(() => answerSwap(organizationId, s.id, true), "Geruild. De lessen staan op hun nieuwe uur.")}>
                      Aanvaarden
                    </button>
                    <button type="button" className={button} disabled={pending} onClick={() => run(() => answerSwap(organizationId, s.id, false), "Je collega krijgt bericht dat je liever niet ruilt.")}>
                      Weigeren
                    </button>
                  </>
                )}
                {s.status === "gevraagd" && !s.incoming && (
                  <button type="button" className={button} disabled={pending} onClick={() => run(() => withdrawSwap(organizationId, s.id), "Je vraag is ingetrokken.")}>
                    Intrekken
                  </button>
                )}
                {s.status === "aanvaard" && (
                  <button type="button" className={button} disabled={pending} onClick={() => run(() => undoSwap(organizationId, s.id), "De ruil is teruggezet.")}>
                    Terugzetten
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div className="mt-4" data-swap-choices>
          <p className="max-w-prose text-sm text-ink-soft">
            Kies een les van een collega in dezelfde klas. Je collega krijgt een melding; pas als die aanvaardt, wisselen de lessen van uur. De
            roostermaker ziet de ruil bij de vervangingen.
          </p>
          {mine.map((label) => (
            <div key={label} className="mt-3">
              <p className="text-sm font-medium">{label}</p>
              <ul className="mt-1 flex flex-col gap-1">
                {choices
                  .filter((c) => c.mine === label)
                  .map((c) => (
                    <li key={`${c.otherLessonId}@${c.otherPeriod}`}>
                      <button
                        type="button"
                        className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-mist"
                        disabled={pending}
                        data-swap-option
                        onClick={() =>
                          run(
                            () => requestSwap(organizationId, date, { lessonId: c.lessonId, period: c.period, otherLessonId: c.otherLessonId, otherPeriod: c.otherPeriod }),
                            "Je vraag is verstuurd. Je ziet hier wanneer je collega antwoordt.",
                          )
                        }
                      >
                        Ruilen met {c.theirs}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          <button type="button" className="mt-3 rounded-lg px-4 py-2 text-sm font-medium" onClick={() => setOpen(false)}>
            Annuleren
          </button>
        </div>
      )}

      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
