"use client";

import Link from "next/link";
import { use, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/errors";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export function ResetForm({ searchParams }: Props) {
  const params = use(searchParams);
  const token = typeof params.token === "string" ? params.token : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div data-reset-done>
        <h1 className="text-3xl font-semibold tracking-tight">Je wachtwoord is aangepast</h1>
        <p className="mt-4 leading-relaxed text-ink-soft">Je kan je nu aanmelden met je nieuwe wachtwoord.</p>
        <Link href="/login" className="mt-6 inline-block rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-ink-deep">
          Aanmelden
        </Link>
      </div>
    );
  }

  if (!token) {
    return (
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Deze link werkt niet meer</h1>
        <p className="mt-4 leading-relaxed text-ink-soft">Ze is verlopen of al gebruikt. Vraag een nieuwe link aan.</p>
        <Link href="/wachtwoord-vergeten" className="mt-6 inline-block font-medium underline underline-offset-2">
          Nieuwe link aanvragen
        </Link>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const password = String(form.get("password"));
        if (password !== String(form.get("again"))) {
          setError("De twee wachtwoorden zijn niet hetzelfde.");
          return;
        }
        setBusy(true);
        setError(null);
        const result = await authClient.resetPassword({ newPassword: password, token });
        setBusy(false);
        if (result.error) setError(authErrorMessage(result.error, "Het wachtwoord aanpassen lukte niet. Vraag een nieuwe link aan."));
        else setDone(true);
      }}
    >
      <h1 className="text-3xl font-semibold tracking-tight">Kies een nieuw wachtwoord</h1>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Nieuw wachtwoord
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          className="rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Nog een keer
        <input
          name="again"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          className="rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink"
        />
      </label>
      {error && (
        <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="mt-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80">
        {busy ? "Even geduld…" : "Wachtwoord bewaren"}
      </button>
    </form>
  );
}
