"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { entityItems, pageItems, quickKindLabels, searchQuick, type Named, type QuickItem } from "@/lib/quick-nav";

type Names = { classes: Named[]; teachers: Named[]; rooms: Named[] };

/** Typt iemand in een veld, dan is "/" gewoon een teken en geen sneltoets. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Snel naar een pagina, het rooster van een klas, leerkracht of lokaal, of een uitleg bij de hulp.
 * Openen met de knop, met Ctrl+K (Cmd+K op een Mac) of met "/". Pijltjes kiezen, Enter gaat erheen.
 */
export function QuickNav({ schoolId }: { schoolId: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [names, setNames] = useState<Names | null>(null);
  const listId = useId();

  const items = useMemo(() => [...(names ? entityItems(schoolId, names) : []), ...pageItems(schoolId)], [names, schoolId]);
  const found = useMemo(() => searchQuick(items, query), [items, query]);
  const current = Math.min(active, Math.max(found.length - 1, 0));

  const open = () => {
    setQuery("");
    setActive(0);
    dialog.current?.showModal();
    input.current?.focus();
    // De namen pas ophalen als iemand zoekt; daarna blijven ze tot de volgende pagina.
    if (!names) {
      fetch(`/api/zoeken?school=${encodeURIComponent(schoolId)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: Names | null) => d && setNames(d))
        .catch(() => {});
    }
  };

  const go = (item: QuickItem | undefined) => {
    if (!item) return;
    dialog.current?.close();
    router.push(item.href);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialog.current?.open) return;
      const combo = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k";
      const slash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target);
      if (!combo && !slash) return;
      e.preventDefault();
      open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((current + 1) % Math.max(found.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((current - 1 + found.length) % Math.max(found.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(found[current]);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="flex items-center gap-2 rounded-md px-1 py-1.5 text-sm font-medium whitespace-nowrap text-ink-soft hover:text-ink 2xl:px-3"
        aria-keyshortcuts="Control+K /"
        title="Snel naar een pagina, klas, leerkracht of lokaal (Ctrl+K)"
        data-quick-nav-open
      >
        Zoeken
        <kbd className="hidden rounded border border-rule px-1 font-sans text-xs text-ink-soft xl:inline">Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${listId}-title`}
        className="mx-auto mt-[12vh] w-[min(36rem,calc(100%-2rem))] rounded-xl bg-paper p-0 text-ink shadow-[0_20px_60px_rgb(0_25_94/0.25)] backdrop:bg-ink-deep/40"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        data-quick-nav
      >
        <div className="flex flex-col">
          <h2 id={`${listId}-title`} className="sr-only">
            Snel naar
          </h2>
          <input
            ref={input}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onInputKey}
            placeholder="Klas, leerkracht, lokaal of pagina"
            aria-label="Snel naar"
            role="combobox"
            aria-expanded="true"
            aria-controls={`${listId}-list`}
            aria-autocomplete="list"
            aria-activedescendant={found.length > 0 ? `${listId}-${current}` : undefined}
            autoComplete="off"
            spellCheck={false}
            className="border-b border-rule bg-transparent px-5 py-4 text-lg outline-none placeholder:text-ink-soft"
          />
          {found.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-soft" role="status">
              Niets gevonden voor &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            <ul id={`${listId}-list`} role="listbox" aria-label="Treffers" className="max-h-[50vh] overflow-y-auto py-2">
              {found.map((item, i) => (
                <li
                  key={`${item.kind}:${item.href}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === current}
                  onMouseMove={() => i !== current && setActive(i)}
                  onClick={() => go(item)}
                  className={`flex cursor-pointer items-baseline justify-between gap-4 px-5 py-2 ${i === current ? "bg-mist" : ""}`}
                  data-quick-item={item.kind}
                >
                  <span className="font-medium">{item.label}</span>
                  <span className="shrink-0 text-sm text-ink-soft">{quickKindLabels[item.kind]}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="border-t border-rule px-5 py-2 text-xs text-ink-soft">Pijltjes om te kiezen, Enter om erheen te gaan, Esc om te sluiten.</p>
        </div>
      </dialog>
    </>
  );
}
