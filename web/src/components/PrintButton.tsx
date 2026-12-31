"use client";

/** Een knop die het afdrukvenster opent. */
export function PrintButton({ label = "Afdrukken" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] print:hidden">
      {label}
    </button>
  );
}
