"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { requestAccountByLink } from "@/app/scholen/wish-link-actions";

type Props = {
  token: string;
  request: { email: string; status: "nieuw" | "uitgenodigd" | "geweigerd"; invitationId: string | null } | null;
};

/** Een account aanvragen via de wenslink; de roostermaker beslist en nodigt uit. */
export function AccountRequest({ token, request }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  if (request?.status === "uitgenodigd" && request.invitationId && !editing) {
    return (
      <div className="flex flex-col gap-2 text-sm" data-account-request="uitgenodigd">
        <p>
          De roostermaker heeft je uitgenodigd. Maak je account met <span className="font-medium">{request.email}</span>; daarna
          ben je meteen aan jouw rooster gekoppeld.
        </p>
        <a
          href={`/login?mode=registreren&next=${encodeURIComponent(`/uitnodiging/${request.invitationId}`)}`}
          className="self-start rounded-lg bg-ink px-4 py-2 font-medium text-paper"
        >
          Maak je account
        </a>
      </div>
    );
  }

  if (request?.status === "uitgenodigd" && !editing) {
    return (
      <div className="flex flex-col gap-2 text-sm" data-account-request="verlopen">
        <p role="status">
          Je uitnodiging voor <span className="font-medium">{request.email}</span> is verlopen. Vraag de roostermaker om een
          nieuwe; daarna staat hier weer de knop om je account te maken.
        </p>
      </div>
    );
  }

  const waiting = request?.status === "nieuw" && !editing;
  return (
    <div className="flex flex-col gap-2 text-sm" data-account-request={request?.status ?? "geen"}>
      {waiting ? (
        <>
          <p role="status">
            Je aanvraag voor <span className="font-medium">{request.email}</span> ligt bij de roostermaker. Zodra die je uitnodigt,
            vind je hier de knop om je account te maken.
          </p>
          <button type="button" onClick={() => setEditing(true)} className="self-start font-medium underline underline-offset-2">
            Ander e-mailadres
          </button>
        </>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const email = String(new FormData(e.currentTarget).get("email") ?? "");
            setError(null);
            start(async () => {
              const result = await requestAccountByLink(token, email);
              if (!result.ok) return setError(result.error);
              setEditing(false);
              router.refresh();
            });
          }}
        >
          {request?.status === "geweigerd" && (
            <p className="rounded-md bg-mist px-3 py-2">De roostermaker heeft je vorige aanvraag niet aanvaard. Spreek hem of haar gerust aan.</p>
          )}
          <label className="flex flex-col gap-1">
            <span className="font-medium">E-mailadres voor je account</span>
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              defaultValue={request?.email ?? ""}
              className="rounded-lg border border-rule bg-paper px-3 py-2 outline-none focus:border-ink"
            />
          </label>
          <button type="submit" disabled={busy} className="self-start rounded-lg bg-ink px-4 py-2 font-medium text-paper disabled:opacity-60">
            Account aanvragen
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-alarm">
          {error}
        </p>
      )}
    </div>
  );
}
