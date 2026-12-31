"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { inviteTeam } from "@/app/scholen/team-invite-actions";
import { parseTeamList, type TeamList } from "@/lib/team-list";

type Props = {
  organizationId: string;
  teachers: { id: string; name: string; hasAccount: boolean }[];
  mailEnabled: boolean;
  /** E-mailadressen van wie al meewerkt: die staan in de lijst, maar niet aangevinkt. */
  memberEmails: string[];
};

type Row = TeamList["rows"][number] & { include: boolean; member: boolean };

/** Het hele team in één keer uitnodigen uit een geplakte lijst met namen en e-mailadressen. */
export function TeamInvite({ organizationId, teachers, mailEnabled, memberEmails }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [skipped, setSkipped] = useState<TeamList["skipped"]>([]);
  const [notStaff, setNotStaff] = useState(0);
  const [result, setResult] = useState<{ ok: boolean; text: string; failed?: { email: string; error: string }[] } | null>(null);
  const free = teachers.filter((t) => !t.hasAccount);
  const chosen = rows?.filter((r) => r.include) ?? [];

  const prepare = () => {
    const list = parseTeamList(
      text,
      free.map((t) => ({ id: t.id, name: t.name })),
    );
    const members = new Set(memberEmails.map((e) => e.toLowerCase()));
    setRows(list.rows.map((r) => ({ ...r, include: !members.has(r.email), member: members.has(r.email) })));
    setSkipped(list.skipped);
    setNotStaff(list.notStaff);
    setResult(list.rows.length === 0 ? { ok: false, text: "Roostr vond geen e-mailadressen in de lijst." } : null);
  };
  const update = (line: number, change: Partial<Row>) =>
    setRows((old) => old?.map((r) => (r.line === line ? { ...r, ...change } : r)) ?? null);
  const reset = () => {
    setRows(null);
    setSkipped([]);
    setNotStaff(0);
  };
  const send = () =>
    start(async () => {
      const outcome = await inviteTeam(
        organizationId,
        chosen.map((r) => ({ email: r.email, teacherId: r.teacherId })),
      );
      if (!outcome.ok) return setResult({ ok: false, text: outcome.error });
      const n = outcome.invited ?? 0;
      setResult({
        ok: (outcome.failed?.length ?? 0) === 0,
        text: `${n} ${n === 1 ? "uitnodiging" : "uitnodigingen"} gemaakt.${
          mailEnabled ? " Elke collega krijgt een e-mail." : " Kopieer de links hierboven bij Openstaande uitnodigingen en bezorg ze zelf."
        }`,
        failed: outcome.failed,
      });
      setText("");
      reset();
      router.refresh();
    });

  return (
    <section className="mt-8 rounded-xl bg-paper p-6" aria-labelledby="team-invite-title" data-team-invite>
      <h2 id="team-invite-title" className="text-lg font-semibold">
        Het hele team uitnodigen
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Plak een lijst met namen en e-mailadressen, bv. uit Excel of de gebruikerslijst van het schoolplatform. Roostr zoekt
        bij elke naam de leerkracht in de gegevens: wie de uitnodiging aanvaardt, ziet meteen het eigen rooster. Leerlingen
        en ouders in de lijst slaat Roostr over. Iedereen wordt uitgenodigd als leerkracht.
      </p>

      {rows === null ? (
        <div className="mt-4 flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Lijst met namen en adressen
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={5}
              placeholder={"Katrien Peeters\tkatrien.peeters@school.be\nTom Janssens\ttom.janssens@school.be"}
              className="rounded-lg border border-rule px-3 py-2 font-mono text-xs font-normal outline-none focus:border-ink"
            />
          </label>
          <button
            type="button"
            onClick={prepare}
            disabled={!text.trim()}
            className="self-start rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] disabled:opacity-60"
          >
            Uitnodigingen voorbereiden
          </button>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3" data-team-invite-rows={rows.length}>
          <p className="text-sm" role="status">
            {rows.length} {rows.length === 1 ? "collega" : "collega's"} gevonden, waarvan{" "}
            {rows.filter((r) => r.teacherId).length} bij een leerkracht in de gegevens.
            {notStaff > 0 && ` ${notStaff} ${notStaff === 1 ? "leerling of ouder" : "leerlingen of ouders"} overgeslagen.`}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-ink-soft">
                <tr>
                  <th className="py-2 pr-3 font-medium">Mee</th>
                  <th className="py-2 pr-3 font-medium">Naam</th>
                  <th className="py-2 pr-3 font-medium">Adres</th>
                  <th className="py-2 font-medium">Leerkracht in de gegevens</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className="border-t border-rule" data-team-invite-row={r.email}>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={r.include}
                        onChange={(e) => update(r.line, { include: e.target.checked })}
                        aria-label={`Mee uitnodigen: ${r.name}`}
                      />
                    </td>
                    <td className="py-2 pr-3 font-medium">
                      {r.name}
                      {r.member && <span className="font-normal text-ink-soft"> (werkt al mee)</span>}
                    </td>
                    <td className="py-2 pr-3">{r.email}</td>
                    <td className="py-2">
                      <select
                        value={r.teacherId ?? ""}
                        onChange={(e) => update(r.line, { teacherId: e.target.value || null })}
                        aria-label={`Koppelen aan een leerkracht: ${r.name}`}
                        className="rounded-lg border border-rule bg-paper px-2 py-1"
                      >
                        <option value="">niet koppelen</option>
                        {free.map((t) => (
                          <option
                            key={t.id}
                            value={t.id}
                            disabled={t.id !== r.teacherId && rows.some((o) => o.teacherId === t.id)}
                          >
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {skipped.length > 0 && (
            <div className="rounded-md bg-mist px-3 py-2 text-sm" data-team-invite-skipped={skipped.length}>
              <p className="font-medium">Niet uitgenodigd:</p>
              <ul className="mt-1 list-disc pl-5">
                {skipped.map((s) => (
                  <li key={s.line}>
                    rij {s.line}: {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={send}
              disabled={pending || chosen.length === 0}
              className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60"
            >
              Nodig {chosen.length} {chosen.length === 1 ? "collega" : "collega's"} uit
            </button>
            <button type="button" onClick={reset} disabled={pending} className="text-sm font-medium underline underline-offset-2">
              Opnieuw beginnen
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className={`mt-4 text-sm ${result.ok ? "" : "text-alarm"}`} role={result.ok ? "status" : "alert"} data-team-invite-result>
          <p>{result.text}</p>
          {result.failed && result.failed.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {result.failed.map((f) => (
                <li key={f.email}>
                  {f.email}: {f.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {rows === null && teachers.length === 0 && (
        <p className="mt-3 text-sm text-ink-soft">Er staan nog geen leerkrachten in de gegevens: uitnodigen kan wel, koppelen later.</p>
      )}
    </section>
  );
}
