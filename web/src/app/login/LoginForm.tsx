"use client";

import Link from "next/link";
import { use, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/errors";
import { cleanCode } from "@/lib/two-factor";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  providers: ("microsoft" | "google")[];
  // Kan Roostr e-mails versturen? Dan bevestig je je e-mailadres en kan je een nieuw wachtwoord aanvragen.
  mailEnabled: boolean;
};

const providerLabels = { microsoft: "Verder met Microsoft", google: "Verder met Google" };

export function LoginForm({ searchParams, providers, mailEnabled }: Props) {
  const params = use(searchParams);
  const rawNext = typeof params.next === "string" ? params.next : "/scholen";
  // Alleen interne paden, zodat de link niet naar een andere site kan sturen.
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/scholen";
  const [mode, setMode] = useState<"aanmelden" | "registreren">(params.mode === "registreren" ? "registreren" : "aanmelden");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Na het registreren met een mailserver: wachten tot het e-mailadres bevestigd is.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  // Tweestapsverificatie: na een juist wachtwoord nog een code uit de app of een reservecode.
  const [secondStep, setSecondStep] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const result =
      mode === "aanmelden"
        ? await authClient.signIn.email({ email, password, callbackURL: next })
        : await authClient.signUp.email({ email, password, name: String(form.get("name")).trim(), callbackURL: next });
    if (result.error) {
      if (result.error.code === "EMAIL_NOT_VERIFIED") {
        // Bij het aanmelden stuurt Roostr vanzelf een nieuwe bevestigingsmail.
        setSentTo(email);
      } else {
        setError(authErrorMessage(result.error, "Aanmelden lukte niet. Probeer het opnieuw."));
      }
      setBusy(false);
      return;
    }
    if (result.data && "twoFactorRedirect" in result.data && result.data.twoFactorRedirect) {
      setSecondStep(true);
      setBusy(false);
      return;
    }
    if (mode === "registreren" && mailEnabled && !result.data?.token) {
      setSentTo(email);
      setBusy(false);
      return;
    }
    window.location.assign(next);
  }

  if (secondStep) {
    return <SecondStep next={next} onRestart={() => setSecondStep(false)} />;
  }

  if (sentTo) {
    return (
      <div data-verify-email>
        <h1 className="text-3xl font-semibold tracking-tight">Bevestig je e-mailadres</h1>
        <p className="mt-4 leading-relaxed text-ink-soft">
          We stuurden een e-mail naar <span className="font-medium text-ink">{sentTo}</span>. Klik op de link in die mail
          om verder te gaan. Kijk ook even bij ongewenste mail.
        </p>
        <button
          type="button"
          disabled={resent}
          onClick={async () => {
            await authClient.sendVerificationEmail({ email: sentTo, callbackURL: next });
            setResent(true);
          }}
          className="mt-6 font-medium underline underline-offset-2 disabled:no-underline disabled:opacity-70"
        >
          {resent ? "Een nieuwe mail is onderweg." : "Stuur de mail opnieuw"}
        </button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">
        {mode === "aanmelden" ? "Meld je aan" : "Maak een account"}
      </h1>
      <p className="mt-2 text-sm text-ink-soft">
        {mode === "aanmelden" ? "Nog geen account? " : "Heb je al een account? "}
        <button
          type="button"
          className="font-medium text-ink underline underline-offset-2"
          onClick={() => {
            setMode(mode === "aanmelden" ? "registreren" : "aanmelden");
            setError(null);
          }}
        >
          {mode === "aanmelden" ? "Maak er een" : "Meld je aan"}
        </button>
      </p>

      {providers.length > 0 && (
        <div className="mt-8 flex flex-col gap-2">
          {providers.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => authClient.signIn.social({ provider: p, callbackURL: next })}
              className="rounded-lg border border-rule px-4 py-2.5 text-sm font-medium hover:bg-mist"
            >
              {providerLabels[p]}
            </button>
          ))}
          <p className="my-2 text-center text-xs text-ink-soft">of met je e-mailadres</p>
        </div>
      )}

      <form onSubmit={onSubmit} className={`${providers.length ? "" : "mt-8"} flex flex-col gap-4`}>
        {mode === "registreren" && <Field label="Naam" name="name" autoComplete="name" required />}
        <Field label="E-mailadres" name="email" type="email" autoComplete="email" required />
        <Field
          label="Wachtwoord"
          name="password"
          type="password"
          autoComplete={mode === "aanmelden" ? "current-password" : "new-password"}
          minLength={8}
          required
        />
        {mode === "aanmelden" && mailEnabled && (
          <Link href="/wachtwoord-vergeten" className="-mt-2 self-start text-sm font-medium underline underline-offset-2">
            Wachtwoord vergeten?
          </Link>
        )}
        {error && (
          <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80"
        >
          {busy ? "Even geduld…" : mode === "aanmelden" ? "Aanmelden" : "Account maken"}
        </button>
      </form>
    </div>
  );
}

function SecondStep({ next, onRestart }: { next: string; onRestart: () => void }) {
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    // Een reservecode heeft een streepje en hoofdletters die tellen; uit een code van de app mogen spaties weg.
    const raw = String(form.get("code"));
    const code = backup ? raw.replace(/\s/g, "") : cleanCode(raw);
    const trustDevice = form.get("trust") === "on";
    const result = backup
      ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice });
    if (result.error) {
      setError(authErrorMessage(result.error, "Die code klopt niet. Probeer het opnieuw."));
      setBusy(false);
      return;
    }
    window.location.assign(next);
  }

  return (
    <div data-second-step>
      <h1 className="text-3xl font-semibold tracking-tight">Nog één stap</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        {backup
          ? "Typ een van je reservecodes. Elke code werkt één keer."
          : "Open je app voor codes (bv. Microsoft Authenticator) en typ de code die bij Roostr staat."}
      </p>
      <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-4" key={backup ? "reserve" : "app"}>
        {backup ? (
          <Field label="Reservecode" name="code" autoComplete="off" autoCapitalize="none" spellCheck={false} required />
        ) : (
          <Field label="Code uit je app" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required />
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="trust" className="h-4 w-4" />
          Vraag op deze computer 30 dagen geen code meer
        </label>
        {error && (
          <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80"
        >
          {busy ? "Even geduld…" : "Verder"}
        </button>
      </form>
      <div className="mt-6 flex flex-col items-start gap-2 text-sm">
        <button
          type="button"
          className="font-medium underline underline-offset-2"
          onClick={() => {
            setBackup(!backup);
            setError(null);
          }}
        >
          {backup ? "Gebruik de code uit je app" : "Telefoon niet bij? Gebruik een reservecode"}
        </button>
        <button type="button" className="text-ink-soft underline underline-offset-2" onClick={onRestart}>
          Opnieuw aanmelden
        </button>
      </div>
    </div>
  );
}

function Field({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <input
        {...input}
        className="rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink"
      />
    </label>
  );
}
