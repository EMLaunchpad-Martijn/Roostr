"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { submitWishesByLink } from "@/app/scholen/wish-link-actions";
import { WishesForm, type MyWishRequest } from "@/components/Wishes";
import type { Teacher, TimeGrid } from "@/lib/types";

type Props = {
  token: string;
  grid: TimeGrid;
  teacher: Teacher;
  request: MyWishRequest | null;
  period: string | null;
  closed: boolean;
};

/** Wensen doorgeven via een geheime link, zonder account. */
export function LinkWishes({ token, grid, teacher, request, period, closed }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  return (
    <>
      {sent && (
        <p role="status" className="rounded-lg bg-marker/40 px-4 py-2.5 text-sm" data-wish-sent>
          Je wensen zijn doorgegeven. De roostermaker bekijkt ze en beslist of ze in het rooster komen.
        </p>
      )}
      <WishesForm
        // Na het doorgeven (en het verversen) begint het formulier opnieuw, vanaf wat nu op de roostermaker wacht.
        key={request?.createdAt ?? "geen"}
        grid={grid}
        teacher={teacher}
        request={request}
        period={period}
        closed={closed}
        busy={busy}
        error={error}
        onSubmit={(value) => {
          setError(null);
          setSent(false);
          start(async () => {
            const result = await submitWishesByLink(token, value);
            if (!result.ok) setError(result.error);
            else {
              setSent(true);
              router.refresh();
            }
          });
        }}
      />
    </>
  );
}
