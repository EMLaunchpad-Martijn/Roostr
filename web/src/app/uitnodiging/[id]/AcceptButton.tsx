"use client";

import { useState, useTransition } from "react";
import { acceptInvitation } from "@/app/scholen/actions";

export function AcceptButton({ invitationId }: { invitationId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-8">
      {error && (
        <p role="alert" className="mb-4 rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await acceptInvitation(invitationId);
            if (result && !result.ok) setError(result.error);
          })
        }
        className="rounded-lg bg-ink px-6 py-3 font-medium text-paper hover:bg-ink-deep disabled:opacity-80"
      >
        {pending ? "Bezig…" : "Uitnodiging aanvaarden"}
      </button>
    </div>
  );
}
