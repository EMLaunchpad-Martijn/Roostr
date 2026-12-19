"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveTwoFactorPolicy } from "@/app/scholen/school-actions";
import { roleLabels, type RoleName } from "@/lib/permissions";
import { twoFactorPolicies, twoFactorRequiredFor, type TwoFactorPolicy } from "@/lib/two-factor";

const alarm = "rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm";

type Member = { userId: string; name: string; role: string; enabled: boolean; password: boolean };

/** Een beheerder maakt tweestapsverificatie verplicht, en ziet wie het nog moet aanzetten. */
export function TwoFactorSetting({ organizationId, policy, members }: { organizationId: string; policy: TwoFactorPolicy; members: Member[] }) {
  const router = useRouter();
  const [choice, setChoice] = useState<TwoFactorPolicy>(policy);
  const [saved, setSaved] = useState<TwoFactorPolicy>(policy);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  // Wie het met de gekozen regel nog moet aanzetten. Wie zich aanmeldt via Microsoft of Google, regelt het daar.
  const missing = members.filter((m) => m.password && !m.enabled && twoFactorRequiredFor(choice, m.role));
  const viaProvider = members.filter((m) => !m.password && twoFactorRequiredFor(choice, m.role)).length;

  const save = () =>
    startSaving(async () => {
      const res = await saveTwoFactorPolicy(organizationId, choice);
      setResult(res.ok ? { ok: true, text: res.message ?? "Bewaard." } : { ok: false, text: res.error });
      if (res.ok) {
        setSaved(choice);
        router.refresh();
      }
    });

  return (
    <section className="mt-8 rounded-xl bg-paper p-6" aria-labelledby="two-factor-setting-title" data-two-factor-setting>
      <h2 id="two-factor-setting-title" className="text-lg font-semibold">
        Tweestapsverificatie
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Met tweestapsverificatie vraagt Roostr bij het aanmelden ook een code uit een app op de telefoon. Maak je het verplicht, dan gaat wie het nog niet
        aanzette eerst naar{" "}
        <Link href="/account" className="underline underline-offset-2">
          Mijn account
        </Link>{" "}
        om het in te stellen. Wie zich aanmeldt via Microsoft of Google, regelt het daar.
      </p>
      <fieldset className="mt-3">
        <legend className="sr-only">Wie moet tweestapsverificatie aanzetten?</legend>
        <div className="flex flex-col gap-1.5 text-sm">
          {twoFactorPolicies.map((p) => (
            <label key={p.value} className="flex items-center gap-2">
              <input
                type="radio"
                name="two-factor-policy"
                value={p.value}
                checked={choice === p.value}
                onChange={() => {
                  setResult(null);
                  setChoice(p.value);
                }}
              />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>
      {choice !== "geen" && (
        <p className="mt-3 max-w-prose text-sm" data-two-factor-missing={missing.length}>
          {missing.length === 0
            ? "Iedereen die het moet, heeft tweestapsverificatie al aan."
            : `Nog niet aangezet: ${missing.map((m) => `${m.name} (${roleLabels[m.role as RoleName] ?? m.role})`).join(", ")}. Zij stellen het in bij hun volgende bezoek.`}
          {viaProvider > 0 && ` ${viaProvider === 1 ? "Eén collega meldt" : `${viaProvider} collega's melden`} zich aan via Microsoft of Google.`}
        </p>
      )}
      <button type="button" onClick={save} disabled={saving || choice === saved} className="mt-4 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80">
        {saving ? "Bezig…" : "Tweestapsverificatie bewaren"}
      </button>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={`mt-3 ${result.ok ? "text-sm text-good" : alarm}`}>
          {result.text}
        </p>
      )}
    </section>
  );
}
