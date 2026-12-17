"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelInvitation, changeRole, inviteColleague, removeColleague } from "@/app/scholen/actions";
import { roleDescriptions, roleLabels, type RoleName } from "@/lib/permissions";

type Member = { id: string; name: string; email: string; role: string };
type Invitation = { id: string; email: string; role: string };

type Props = {
  organizationId: string;
  origin: string;
  myMemberId: string;
  invitableRoles: RoleName[];
  isAdmin: boolean;
  members: Member[];
  invitations: Invitation[];
};

const roleNames = Object.keys(roleLabels) as RoleName[];
const label = (role: string) => roleLabels[role as RoleName] ?? role;

export function TeamManager({ organizationId, origin, myMemberId, invitableRoles, isAdmin, members, invitations }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<RoleName>("leerkracht");
  const [copied, setCopied] = useState<string | null>(null);
  const canInvite = invitableRoles.length > 0;

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error ?? "Dat lukte niet.");
      else router.refresh();
    });

  const linkFor = (id: string) => `${origin}/uitnodiging/${id}`;

  async function copy(id: string) {
    await navigator.clipboard.writeText(linkFor(id));
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <div className="mt-8 flex flex-col gap-8">
      {error && (
        <p role="alert" className="rounded-md bg-alarm-bg px-4 py-2 text-sm text-alarm">
          {error}
        </p>
      )}

      <section className="rounded-xl bg-paper p-5">
        <h2 className="text-lg font-semibold">Leden</h2>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-soft">
              <th className="pb-2 font-medium">Naam</th>
              <th className="pb-2 font-medium">E-mailadres</th>
              <th className="pb-2 font-medium">Rol</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id} className="border-t border-rule">
                <td className="py-2.5 pr-4 font-medium">
                  {m.name}
                  {m.id === myMemberId && <span className="ml-2 text-xs font-normal text-ink-soft">jij</span>}
                </td>
                <td className="py-2.5 pr-4 text-ink-soft">{m.email}</td>
                <td className="py-2.5 pr-4">
                  {isAdmin && m.id !== myMemberId ? (
                    <select
                      aria-label={`Rol van ${m.name}`}
                      value={m.role}
                      disabled={pending}
                      onChange={(e) => run(() => changeRole(organizationId, m.id, e.target.value))}
                      className="rounded-md border border-rule bg-paper px-2 py-1"
                    >
                      {roleNames.map((r) => (
                        <option key={r} value={r}>
                          {roleLabels[r]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    label(m.role)
                  )}
                </td>
                <td className="py-2.5 text-right">
                  {isAdmin && m.id !== myMemberId && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (confirm(`${m.name} verwijderen uit deze school?`)) run(() => removeColleague(organizationId, m.id));
                      }}
                      className="font-medium text-alarm underline underline-offset-2"
                    >
                      Verwijderen
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {canInvite && (
        <section className="rounded-xl bg-paper p-5">
          <h2 className="text-lg font-semibold">Collega uitnodigen</h2>
          <form
            className="mt-4 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const email = String(new FormData(form).get("email"));
              run(async () => {
                const result = await inviteColleague(organizationId, email, role);
                if (result.ok) form.reset();
                return result;
              });
            }}
          >
            <label className="flex min-w-56 flex-1 flex-col gap-1.5 text-sm font-medium">
              E-mailadres
              <input
                name="email"
                type="email"
                required
                placeholder="collega@school.be"
                className="rounded-lg border border-rule px-3 py-2 font-normal outline-none focus:border-ink"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Rol
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as RoleName)}
                className="rounded-lg border border-rule bg-paper px-3 py-2 font-normal"
              >
                {invitableRoles.map((r) => (
                  <option key={r} value={r}>
                    {roleLabels[r]}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80"
            >
              Uitnodiging maken
            </button>
          </form>
          <p className="mt-3 text-sm text-ink-soft">{roleDescriptions[role]}</p>

          {invitations.length > 0 && (
            <>
              <h3 className="mt-6 text-sm font-semibold">Openstaande uitnodigingen</h3>
              <p className="mt-1 text-sm text-ink-soft">
                Roostr verstuurt nog geen e-mails. Kopieer de link en bezorg die zelf aan je collega.
              </p>
              <ul className="mt-3 flex flex-col">
                {invitations.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-rule py-2.5 text-sm">
                    <span className="font-medium">{i.email}</span>
                    <span className="text-ink-soft">{label(i.role)}</span>
                    <span className="ml-auto flex gap-4">
                      <button type="button" onClick={() => copy(i.id)} className="font-medium underline underline-offset-2">
                        {copied === i.id ? "Gekopieerd" : "Link kopiëren"}
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => run(() => cancelInvitation(organizationId, i.id))}
                        className="font-medium text-alarm underline underline-offset-2"
                      >
                        Intrekken
                      </button>
                    </span>
                    <code className="w-full truncate text-xs text-ink-soft">{linkFor(i.id)}</code>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
