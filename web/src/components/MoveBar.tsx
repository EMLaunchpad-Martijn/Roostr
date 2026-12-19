"use client";

import type { MoveCheck } from "@/lib/schedule-check";

type Props = {
  // De gekozen les in woorden, bv. "Wiskunde · 1A · maandag het 2de uur · Lokaal 101".
  selected: string | null;
  pinned: boolean;
  moving: boolean;
  // De gekozen les staat in een blok: verplaats je het hele blok of alleen dit lesuur?
  block?: { size: number; whole: boolean; onChange: (whole: boolean) => void } | null;
  // Uitleg bij het lesuur waar de muis op staat of waar net op geklikt is.
  explain: { where: string; check: MoveCheck } | null;
  canUndo: boolean;
  onPin: () => void;
  onMove: () => void;
  onCancel: () => void;
  onUndo: () => void;
  // De les toch verplaatsen, ook al breekt dat een regel (alleen als dat kan).
  onForce?: () => void;
  canRedo?: boolean;
  onRedo?: () => void;
};

const quiet = "rounded-md border border-rule px-3 py-1.5 text-sm font-medium hover:bg-mist";

/** De balk boven het rooster: wat je met de gekozen les kan doen, en waarom iets niet kan. */
export function MoveBar({ selected, pinned, moving, block, explain, canUndo, onPin, onMove, onCancel, onUndo, onForce, canRedo, onRedo }: Props) {
  return (
    // Tijdens het verplaatsen houdt de balk een vaste hoogte: anders schuift het rooster op zodra de uitleg verschijnt,
    // en valt een klik op een ander lesuur dan waar de muis net was.
    <div
      className={`mb-4 flex ${moving ? "min-h-36" : "min-h-12"} flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-mist px-4 py-2 text-sm print:hidden`}
      aria-live="polite"
      data-move-bar
    >
      {!selected ? (
        <p className="text-ink-soft">Klik op een les om ze vast te zetten of te verplaatsen. Je kan een les ook verslepen.</p>
      ) : moving ? (
        <>
          <div className="min-w-64 flex-1">
            <p className="font-semibold">{selected}</p>
            {explain ? (
              <Explanation {...explain} />
            ) : (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-soft">
                Kies het lesuur waar de les naartoe moet.
                <Swatch className="target-goed" label="kan" />
                <Swatch className="target-minder" label="kan, maar minder goed" />
                <Swatch className="target-kan-niet" label="kan niet" />
              </p>
            )}
          </div>
          {block && <WholeBlock {...block} />}
          {explain?.check.forced && onForce && (
            <button
              type="button"
              onClick={onForce}
              title="De les komt daar toch te staan. Roostr toont welke regel dan niet gehaald wordt; met Ongedaan maken zet je ze terug."
              className={`${quiet} border-alarm text-alarm`}
              data-force-move
            >
              Toch verplaatsen
            </button>
          )}
          <button type="button" onClick={onCancel} className={quiet}>
            Annuleren
          </button>
        </>
      ) : (
        <>
          <p className="min-w-64 flex-1 font-semibold">{selected}</p>
          {block && <WholeBlock {...block} />}
          <button type="button" onClick={onMove} className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-paper hover:bg-ink-deep">
            Verplaatsen
          </button>
          <button type="button" onClick={onPin} className={quiet}>
            {pinned ? "Losmaken" : "Vastzetten"}
          </button>
          <button type="button" onClick={onCancel} className="px-1 text-ink-soft underline underline-offset-2">
            Sluiten
          </button>
        </>
      )}
      {canUndo && !moving && (
        <button type="button" onClick={onUndo} className={`${quiet} ${selected ? "" : "ml-auto"}`} title="Ctrl+Z" aria-keyshortcuts="Control+Z">
          Verplaatsing ongedaan maken
        </button>
      )}
      {canRedo && onRedo && !moving && (
        <button
          type="button"
          onClick={onRedo}
          className={`${quiet} ${selected || canUndo ? "" : "ml-auto"}`}
          title="Ctrl+Shift+Z"
          aria-keyshortcuts="Control+Shift+Z Control+Y"
        >
          Verplaatsing opnieuw doen
        </button>
      )}
    </div>
  );
}

function Explanation({ where, check }: { where: string; check: MoveCheck }) {
  const lead = check.kind === "kan_niet" ? "kan niet" : check.kind === "minder" ? "kan, maar het rooster wordt minder goed" : "kan";
  // De belangrijkste redenen volstaan; een hele lijst leest niemand tijdens het slepen.
  const shown = check.reasons.slice(0, 2);
  const more = check.reasons.length - shown.length;
  const tone = check.kind === "kan_niet" ? "text-alarm" : check.kind === "goed" ? "text-good" : "";
  return (
    <p className={`mt-0.5 leading-relaxed ${tone}`} data-explain={check.kind}>
      <span className="font-medium">
        Naar {where}: {lead}.
      </span>{" "}
      {shown.map((r) => (/[.!]$/.test(r) ? r : `${r[0].toUpperCase()}${r.slice(1)}.`)).join(" ")}
      {more > 0 && ` En nog ${more} ${more === 1 ? "andere reden" : "andere redenen"}.`}
    </p>
  );
}

/** Een blok gaat in zijn geheel mee; uitvinken verplaatst alleen het gekozen lesuur. */
function WholeBlock({ size, whole, onChange }: { size: number; whole: boolean; onChange: (whole: boolean) => void }) {
  return (
    <label className="inline-flex items-center gap-2" data-whole-block>
      <input type="checkbox" checked={whole} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-ink" />
      Het hele blok ({size} lesuren)
    </label>
  );
}

function Swatch({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span className={`inline-block h-3.5 w-3.5 rounded-sm ${className}`} />
      {label}
    </span>
  );
}
