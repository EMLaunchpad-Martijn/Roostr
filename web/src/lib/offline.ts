// Mijn dag zonder internet: de service worker (public/sw.js) bewaart de laatst geopende versie op het toestel.
// Deze namen moeten gelijk zijn aan die in public/sw.js.
export const OFFLINE_PAGES_CACHE = "roostr-paginas-v1";

/** De pagina's die offline te bekijken zijn: Mijn dag en Mijn week. Zelfde regel als OFFLINE_PAGE in public/sw.js. */
export const OFFLINE_PAGE = /^\/scholen\/[^/]+\/mijn-dag(\/week)?$/;

/** Bij afmelden: wat op dit toestel bewaard is, meteen weg (een volgende gebruiker ziet het niet). */
export async function clearOfflinePages(): Promise<void> {
  if (typeof caches === "undefined") return;
  await caches.delete(OFFLINE_PAGES_CACHE).catch(() => false);
}

/** Zelfde naam als STATIC in public/sw.js: scripts, opmaak, letters en afbeeldingen. */
export const OFFLINE_FILES_CACHE = "roostr-bestanden-v1";

/** Welke geladen bestanden mee bewaard worden (zelfde regels als de service worker). */
export function offlineFile(url: string, origin: string): boolean {
  if (!url.startsWith(origin)) return false;
  const path = new URL(url).pathname;
  return path.startsWith("/_next/static/") || path.startsWith("/_next/image") || /\.(png|svg|woff2?)$/.test(path);
}

/**
 * De service worker bewaart alleen gewone paginaladingen. De allereerste keer stond hij nog niet klaar, en na
 * een klik binnen Roostr laadt er geen nieuwe pagina: dan bewaart de pagina zichzelf en de bestanden die ze laadde.
 */
export async function saveForOffline(): Promise<void> {
  if (typeof caches === "undefined" || !OFFLINE_PAGE.test(location.pathname)) return;
  const files = await caches.open(OFFLINE_FILES_CACHE);
  const loaded = performance.getEntriesByType("resource").map((entry) => entry.name);
  await Promise.all(
    loaded
      .filter((url) => offlineFile(url, location.origin))
      .map(async (url) => {
        if (!(await files.match(url, { ignoreVary: true }))) await files.add(url).catch(() => undefined);
      }),
  );
  const response = await fetch(location.href, { credentials: "same-origin" }).catch(() => null);
  if (!response || !response.ok || response.redirected || !(response.headers.get("content-type") ?? "").includes("text/html")) return;
  const pages = await caches.open(OFFLINE_PAGES_CACHE);
  await pages.put(location.href, response.clone());
  await pages.put(`${location.origin}${location.pathname}?laatst-bewaard`, response);
}
