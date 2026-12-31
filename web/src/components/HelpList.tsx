"use client";

import Link from "next/link";
import { useState } from "react";
import { matchesHelp, type HelpTopic } from "@/lib/help";

/** De onderwerpen van de hulppagina, per thema, met een zoekveld dat meteen filtert. */
export function HelpList({ topics, groups, school, initialQuery }: { topics: HelpTopic[]; groups: string[]; school: string | null; initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const shown = topics.filter((t) => matchesHelp(t, query));
  return (
    <div className="mt-6 flex flex-col gap-8">
      <label className="flex max-w-md flex-col gap-1.5 text-sm font-medium">
        Zoeken in de hulp
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="bv. vervanging, stage, Excel"
          className="rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink"
        />
      </label>
      {shown.length === 0 && (
        <p className="text-ink-soft" data-help-empty>
          Niets gevonden voor “{query}”. Probeer een ander woord.
        </p>
      )}
      {groups.map((group) => {
        const list = shown.filter((t) => t.group === group);
        if (list.length === 0) return null;
        return (
          <section key={group} aria-labelledby={`hulp-${group}`}>
            <h2 id={`hulp-${group}`} className="text-xl font-semibold">
              {group}
            </h2>
            <div className="mt-3 flex flex-col gap-3">
              {list.map((t) => (
                <article key={t.id} id={t.id} className="rounded-xl bg-paper p-5" data-help-topic={t.id}>
                  <h3 className="text-lg font-semibold">{t.title}</h3>
                  <ul className="mt-2 flex max-w-prose list-disc flex-col gap-1.5 pl-5 leading-relaxed">
                    {t.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                  {t.path !== null && (
                    <p className="mt-3 text-sm">
                      {school ? (
                        <Link href={`/scholen/${school}${t.path ? `/${t.path}` : ""}`} className="font-medium underline underline-offset-2">
                          Naar {t.page}
                        </Link>
                      ) : (
                        <span className="text-ink-soft">In Roostr: {t.page}</span>
                      )}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
