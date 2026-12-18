import { pictos, type PictoKey } from "@/lib/pictos";

/** Een pictogram in een gekleurd vlak. `size` in rem; het woordje (FR, EN) staat in de tekening. */
export function PictoIcon({ picto, text, size = 3, muted = false, label }: { picto: PictoKey; text?: string; size?: number; muted?: boolean; label?: string }) {
  const p = pictos[picto] ?? pictos.les;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-[22%]"
      style={{ width: `${size}rem`, height: `${size}rem`, background: muted ? "var(--color-mist)" : p.bg, color: muted ? "var(--color-ink-soft)" : p.ink }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-picto={picto}
    >
      <svg viewBox="0 0 24 24" width="70%" height="70%" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        {p.paths.map((d) => (
          <path key={d} d={d} />
        ))}
        {p.circles?.map(([cx, cy, r]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
        ))}
        {text && (
          <text x="12" y="10.8" textAnchor="middle" dominantBaseline="middle" fill="currentColor" stroke="none" fontSize="7" fontWeight="700" fontFamily="inherit">
            {text}
          </text>
        )}
      </svg>
    </span>
  );
}
