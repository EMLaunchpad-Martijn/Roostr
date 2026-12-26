"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function ForgotForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (sentTo) {
    return (
      <div data-reset-sent>
        <h1 className="text-3xl font-semibold tracking-tight">Bekijk je mailbox</h1>
        <p className="mt-4 leading-relaxed text-ink-soft">
          Als er een account bestaat voor <span className="font-medium text-ink">{sentTo}</span>, dan is er een e-mail
          onderweg met een link om een nieuw wachtwoord te kiezen. De link werkt één uur.
        </p>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const email = String(new FormData(e.currentTarget).get("email")).trim();
        const result = await authClient.requestPasswordReset({ email, redirectTo: "/wachtwoord-herstellen" });
        setBusy(false);
        // Bestaat het adres niet, dan zegt Roostr dat niet: zo kan niemand uitvissen wie een account heeft.
        if (result.error && result.error.status !== 200) setError("De mail versturen lukte niet. Probeer het straks opnieuw.");
        else setSentTo(email);
      }}
    >
      <h1 className="text-3xl font-semibold tracking-tight">Wachtwoord vergeten</h1>
      <p className="text-sm leading-relaxed text-ink-soft">
        Vul het e-mailadres van je account in. Je krijgt een mail met een link om een nieuw wachtwoord te kiezen.
      </p>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        E-mailadres
        <input
          name="email"
          type="email"
          autoComplete="email"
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
        {busy ? "Even geduld…" : "Stuur me een link"}
      </button>
    </form>
  );
}
