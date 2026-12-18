"use client";

import { useRef, useState, useTransition } from "react";
import { saveSchoolLogo } from "@/app/scholen/school-actions";
import { fitLogo, LOGO_MAX_BYTES, LOGO_MAX_HEIGHT, LOGO_MAX_WIDTH } from "@/lib/logo";

type Props = { organizationId: string; schoolName: string; logo: string | null };

const alarm = "rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm";

/** Hoeveel bytes een data-URL in base64 ongeveer voorstelt. */
const sizeOf = (url: string) => Math.floor(((url.length - url.indexOf(",") - 1) * 3) / 4);

/** Leest een gekozen bestand en verkleint het in de browser tot een PNG (of een JPEG als de PNG te groot is). */
async function shrink(file: File): Promise<string> {
  const source = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = source;
    await img.decode();
    // Een SVG zonder afmetingen krijgt het volle kader.
    const size = fitLogo(img.naturalWidth || LOGO_MAX_WIDTH, img.naturalHeight || LOGO_MAX_HEIGHT);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, size.width, size.height);
    const png = canvas.toDataURL("image/png");
    if (sizeOf(png) <= LOGO_MAX_BYTES) return png;
    // Een foto als logo: JPEG op een witte achtergrond is veel kleiner.
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size.width, size.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(source);
  }
}

/** Het logo van de school: komt op afgedrukte roosters, het scherm in de leraarskamer, het digibord en het deurbordje. */
export function LogoSetting({ organizationId, schoolName, logo }: Props) {
  const [current, setCurrent] = useState(logo);
  const [draft, setDraft] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  async function choose(file: File | undefined) {
    setResult(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setResult({ ok: false, text: "Kies een afbeelding (PNG, JPEG, SVG of WebP)." });
      return;
    }
    try {
      setDraft(await shrink(file));
    } catch {
      setResult({ ok: false, text: "Deze afbeelding kon niet gelezen worden. Probeer een PNG of JPEG." });
    }
  }

  function save(value: string | null) {
    setResult(null);
    startSaving(async () => {
      const r = await saveSchoolLogo(organizationId, value);
      if (r.ok) {
        setCurrent(value);
        setDraft(null);
        if (input.current) input.current.value = "";
        setResult({ ok: true, text: r.message ?? "Bewaard." });
      } else setResult({ ok: false, text: r.error });
    });
  }

  const shown = draft ?? current;
  return (
    <section className="mt-8 rounded-xl bg-paper p-6" aria-labelledby="logo-title" data-logo-setting>
      <h2 id="logo-title" className="text-lg font-semibold">
        Logo van de school
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Het logo komt bovenaan de afgedrukte roosters, op het scherm in de leraarskamer, op het digibord en op het deurbordje.
        Roostr verkleint het zelf tot hoogstens {LOGO_MAX_WIDTH} bij {LOGO_MAX_HEIGHT} pixels.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="flex h-24 w-72 max-w-full items-center justify-center rounded-lg bg-mist p-3" data-logo-preview={shown ? (draft ? "nieuw" : "bewaard") : "geen"}>
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- een data-URL, geen bestand om te optimaliseren
            <img src={shown} alt={`Logo van ${schoolName}`} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-sm text-ink-soft">Nog geen logo</span>
          )}
        </div>
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex flex-col gap-1.5 font-medium">
            {current ? "Ander logo kiezen" : "Logo kiezen"}
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif"
              onChange={(e) => choose(e.target.files?.[0])}
              className="font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-mist file:px-3 file:py-1.5 file:font-medium"
            />
          </label>
          <div className="flex flex-wrap gap-3">
            {draft && (
              <button type="button" onClick={() => save(draft)} disabled={saving} className="rounded-lg bg-ink px-5 py-2 font-medium text-paper hover:bg-ink-deep disabled:opacity-80">
                {saving ? "Bezig…" : "Logo bewaren"}
              </button>
            )}
            {!draft && current && (
              <button type="button" onClick={() => save(null)} disabled={saving} className="font-medium underline underline-offset-2">
                {saving ? "Bezig…" : "Logo weghalen"}
              </button>
            )}
          </div>
        </div>
      </div>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={`mt-3 ${result.ok ? "text-sm text-good" : alarm}`}>
          {result.text}
        </p>
      )}
    </section>
  );
}
