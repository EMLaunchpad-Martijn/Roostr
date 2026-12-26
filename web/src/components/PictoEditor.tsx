"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { savePictos } from "@/app/scholen/class-display-actions";
import { autoPicto, pictoFor, pictos, subjectPictoKeys, type PictoChoices, type PictoKey } from "@/lib/pictos";
import { PictoIcon } from "./Picto";

const field = "rounded-lg border border-rule bg-paper px-3 py-1.5 text-sm outline-none focus:border-ink";

/** Per vak een pictogram kiezen; leeg = wat Roostr zelf kiest op basis van de naam. */
export function PictoEditor({ organizationId, subjects, choices: initial }: { organizationId: string; subjects: string[]; choices: PictoChoices }) {
  const router = useRouter();
  const [choices, setChoices] = useState<PictoChoices>(initial);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const options = [...subjectPictoKeys].sort((a, b) => pictos[a].label.localeCompare(pictos[b].label, "nl"));

  const choose = (subject: string, key: string) => {
    setMessage(null);
    setChoices((c) => {
      const next = { ...c };
      if (key) next[subject] = key as PictoKey;
      else delete next[subject];
      return next;
    });
  };
  const save = () =>
    startTransition(async () => {
      const result = await savePictos(organizationId, choices);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setMessage({ ok: true, text: "De pictogrammen zijn bewaard." });
      router.refresh();
    });

  return (
    <details className="mt-8 rounded-xl bg-paper p-5 print:hidden" data-picto-editor>
      <summary className="cursor-pointer font-semibold">Pictogrammen per vak kiezen</summary>
      <p className="mt-2 max-w-prose text-sm text-ink-soft">
        Roostr kiest een pictogram op basis van de naam van het vak. Past het niet, kies dan zelf een ander. Het geldt voor alle
        klassen.
      </p>
      <ul className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
        {subjects.map((subject) => {
          const shown = pictoFor(subject, choices);
          return (
            <li key={subject} className="flex items-center gap-3">
              <PictoIcon picto={shown.key} text={shown.text} size={2.25} />
              <label className="flex min-w-0 flex-1 items-center justify-between gap-3 text-sm font-medium">
                <span className="truncate">{subject}</span>
                <select aria-label={`Pictogram voor ${subject}`} value={choices[subject] ?? ""} onChange={(e) => choose(subject, e.target.value)} className={field}>
                  <option value="">Automatisch ({pictos[autoPicto(subject).key].label})</option>
                  {options.map((key) => (
                    <option key={key} value={key}>
                      {pictos[key].label}
                    </option>
                  ))}
                </select>
              </label>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={save} disabled={pending} className="mt-4 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
        Pictogrammen bewaren
      </button>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </details>
  );
}
