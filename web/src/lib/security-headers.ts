// Beveiligingskoppen voor elke pagina (next.config.ts). Geen volledige Content-Security-Policy voor scripts
// (Next zet inline scripts; dat vraagt nonces), wel wat zonder risico kan.

/** Pagina's met een geheime link die een school in een eigen scherm of website mag tonen (iframe). */
export const embeddable = ["scherm", "klas", "rooster"];

type Header = { key: string; value: string };

const common: Header[] = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Geheime links (scherm, digibord, agenda, uitnodiging) lekken zo niet via de Referer naar een andere site.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

// Geen form-action: aanmelden met Microsoft of Google stuurt na een formulier door naar die site.
const policy = (frameAncestors: string) => `base-uri 'self'; object-src 'none'; frame-ancestors ${frameAncestors}`;

/** De koppen per groep pagina's, in de vorm van `headers()` in next.config.ts. */
export function securityHeaders(production: boolean): { source: string; headers: Header[] }[] {
  const hsts: Header[] = production ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : [];
  const shown = embeddable.map((p) => `${p}/`).join("|");
  return [
    { source: "/:path*", headers: [...common, ...hsts] },
    // Alles behalve de pagina's hierboven: niet in een iframe van een andere site (tegen clickjacking).
    {
      source: `/:path((?!${shown}).*)`,
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: policy("'none'") },
      ],
    },
    ...embeddable.map((p) => ({ source: `/${p}/:path*`, headers: [{ key: "Content-Security-Policy", value: policy("*") }] })),
  ];
}
