"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { encode } from "uqr";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/errors";
import { backupCodesText, cleanCode, groupSecret, qrPath, totpSecretOf } from "@/lib/two-factor";

const field = "rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink";
const label = "flex flex-col gap-1.5 text-sm font-medium";
const primary = "self-start rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80";
const secondary = "self-start rounded-lg border border-rule px-4 py-2 text-sm font-medium hover:bg-mist disabled:opacity-80";

type Step = { kind: "start" } | { kind: "scan"; uri: string; codes: string[] } | { kind: "codes"; codes: string[]; fresh: boolean };

function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
      {error}
    </p>
  );
}

/** Tweestapsverificatie aanzetten, reservecodes vernieuwen of uitzetten, op Mijn account. */
export function TwoFactorForm({ enabled, email }: { enabled: boolean; email: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: "start" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run<T>(call: () => Promise<{ data: T | null; error: { code?: string } | null }>, fallback: string): Promise<T | null> {
    setBusy(true);
    setError(null);
    const result = await call();
    setBusy(false);
    if (result.error || !result.data) {
      setError(authErrorMessage(result.error, fallback));
      return null;
    }
    return result.data;
  }

  if (step.kind === "codes") {
    return <BackupCodes codes={step.codes} email={email} fresh={step.fresh} onDone={() => (setStep({ kind: "start" }), router.refresh())} />;
  }

  if (step.kind === "scan") {
    return (
      <ScanStep
        uri={step.uri}
        busy={busy}
        error={error}
        onCancel={() => (setStep({ kind: "start" }), setError(null))}
        onCode={async (code) => {
          const ok = await run(() => authClient.twoFactor.verifyTotp({ code: cleanCode(code) }), "Die code klopt niet.");
          if (ok) setStep({ kind: "codes", codes: step.codes, fresh: true });
        }}
      />
    );
  }

  if (!enabled) {
    return (
      <form
        className="mt-4 flex max-w-prose flex-col gap-4 text-sm"
        data-two-factor="uit"
        onSubmit={async (e) => {
          e.preventDefault();
          const password = String(new FormData(e.currentTarget).get("password"));
          const data = await run(() => authClient.twoFactor.enable({ password, issuer: "Roostr" }), "Aanzetten lukte niet. Probeer het opnieuw.");
          if (data && "totpURI" in data) setStep({ kind: "scan", uri: data.totpURI, codes: data.backupCodes });
        }}
      >
        <p className="leading-relaxed">
          Met tweestapsverificatie vraagt Roostr bij het aanmelden naast je wachtwoord ook een code uit een app op je telefoon,
          zoals Microsoft Authenticator of Google Authenticator. Wie je wachtwoord kent, kan dan nog niet binnen. Aangeraden
          voor wie de gegevens van een school beheert.
        </p>
        <label className={`${label} max-w-md`}>
          Je wachtwoord
          <input name="password" type="password" required autoComplete="current-password" className={field} />
        </label>
        <ErrorLine error={error} />
        <button type="submit" disabled={busy} className={primary}>
          {busy ? "Bezig…" : "Tweestapsverificatie aanzetten"}
        </button>
      </form>
    );
  }

  return (
    <div className="mt-4 flex max-w-prose flex-col gap-4 text-sm" data-two-factor="aan">
      <p className="leading-relaxed">
        <span className="font-medium text-good">Tweestapsverificatie staat aan.</span> Bij het aanmelden vraagt Roostr een code
        uit je app. Telefoon kwijt? Gebruik een reservecode.
      </p>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const password = String(form.get("password"));
          const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
          if (action === "uitzetten") {
            const ok = await run(() => authClient.twoFactor.disable({ password }), "Uitzetten lukte niet. Probeer het opnieuw.");
            if (ok) router.refresh();
          } else {
            const data = await run(() => authClient.twoFactor.generateBackupCodes({ password }), "Nieuwe codes maken lukte niet.");
            if (data) setStep({ kind: "codes", codes: data.backupCodes, fresh: false });
          }
        }}
      >
        <label className={`${label} max-w-md`}>
          Je wachtwoord
          <input name="password" type="password" required autoComplete="current-password" className={field} />
        </label>
        <ErrorLine error={error} />
        <div className="flex flex-wrap gap-3">
          <button type="submit" value="codes" disabled={busy} className={secondary}>
            Nieuwe reservecodes maken
          </button>
          <button type="submit" value="uitzetten" disabled={busy} className={secondary}>
            Tweestapsverificatie uitzetten
          </button>
        </div>
      </form>
    </div>
  );
}

function ScanStep({
  uri,
  busy,
  error,
  onCode,
  onCancel,
}: {
  uri: string;
  busy: boolean;
  error: string | null;
  onCode: (code: string) => void;
  onCancel: () => void;
}) {
  const secret = totpSecretOf(uri);
  const qr = useMemo(() => {
    const result = encode(uri, { ecc: "M", border: 2 });
    return { size: result.size, path: qrPath(result.data) };
  }, [uri]);
  return (
    <form
      className="mt-4 flex max-w-prose flex-col gap-4 text-sm"
      data-two-factor="scan"
      onSubmit={(e) => {
        e.preventDefault();
        onCode(String(new FormData(e.currentTarget).get("code")));
      }}
    >
      <p className="leading-relaxed">
        Open je app voor codes, kies <span className="font-medium">account toevoegen</span> en scan deze QR-code. Lukt scannen
        niet? Typ dan de sleutel eronder over.
      </p>
      <svg
        role="img"
        aria-label="QR-code om Roostr in je app toe te voegen"
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        className="h-48 w-48 rounded-md bg-white"
        shapeRendering="crispEdges"
        data-two-factor-qr
      >
        <path d={qr.path} fill="#000" />
      </svg>
      {secret && (
        <div>
          <p className="font-medium">Sleutel om over te typen</p>
          <code className="mt-1 inline-block max-w-sm rounded bg-mist px-2 py-1 font-medium tracking-wide break-words" data-two-factor-secret>
            {groupSecret(secret)}
          </code>
        </div>
      )}
      <label className={`${label} max-w-sm`}>
        Code uit je app
        <input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} className={field} />
        <span className="font-normal text-ink-soft">Zes cijfers. De code verandert elke 30 seconden.</span>
      </label>
      <ErrorLine error={error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className={primary}>
          {busy ? "Bezig…" : "Code bevestigen"}
        </button>
        <button type="button" onClick={onCancel} className={secondary}>
          Annuleren
        </button>
      </div>
    </form>
  );
}

function BackupCodes({ codes, email, fresh, onDone }: { codes: string[]; email: string; fresh: boolean; onDone: () => void }) {
  const today = new Date().toLocaleDateString("nl-BE");
  const href = useMemo(() => `data:text/plain;charset=utf-8,${encodeURIComponent(backupCodesText(codes, email, today))}`, [codes, email, today]);
  return (
    <div className="mt-4 flex max-w-prose flex-col gap-4 text-sm" data-two-factor="codes">
      <p role="status" className="leading-relaxed">
        {fresh && <span className="font-medium text-good">Tweestapsverificatie staat aan. </span>}
        Bewaar deze reservecodes op een veilige plek. Heb je je telefoon niet bij, dan meld je je aan met een van deze codes.
        Elke code werkt één keer{fresh ? "." : "; de vorige codes werken niet meer."}
      </p>
      <ul className="grid max-w-sm grid-cols-2 gap-x-6 gap-y-1 rounded-md bg-mist px-4 py-3 font-mono" data-backup-codes>
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <a href={href} download="roostr-reservecodes.txt" className={secondary}>
          Download als tekstbestand
        </a>
        <button type="button" onClick={onDone} className={primary}>
          Ik heb ze bewaard
        </button>
      </div>
    </div>
  );
}
