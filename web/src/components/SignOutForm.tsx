"use client";

import type { ReactNode } from "react";
import { signOut } from "@/app/scholen/actions";
import { clearOfflinePages } from "@/lib/offline";

/** Afmelden; wist eerst de offline bewaarde pagina's (Mijn dag) op dit toestel. */
export function SignOutForm({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <form action={signOut} onSubmit={() => void clearOfflinePages()} className={className}>
      {children}
    </form>
  );
}
