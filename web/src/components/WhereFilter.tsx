"use client";

import { useEffect, useState } from "react";

/**
 * Een zoekveld dat de rijen van "Waar is wie?" filtert op naam, vak, lokaal of klas. Rijen hebben
 * `data-search` met de tekst waarop gezocht wordt; wat niet past, krijgt `hidden`.
 */
export function WhereFilter() {
  const [query, setQuery] = useState("");
  useEffect(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const row of document.querySelectorAll<HTMLElement>("[data-where] [data-search]")) {
      const hit = words.every((w) => (row.dataset.search ?? "").includes(w));
      row.hidden = !hit;
      if (hit) shown++;
    }
    document.querySelector<HTMLElement>("[data-where-empty]")?.toggleAttribute("hidden", shown > 0 || words.length === 0);
  }, [query]);
  return (
    <label className="flex flex-col gap-1 text-sm font-medium print:hidden">
      Zoeken
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Naam, klas, vak of lokaal"
        className="w-72 rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink"
        autoFocus
      />
    </label>
  );
}
