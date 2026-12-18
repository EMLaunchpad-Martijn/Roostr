// Service worker van Roostr: pushberichten, en Mijn dag en Mijn week ook zonder internet.
// Hij bewaart alleen die twee pagina's (de laatste 20 geopende) en de bestanden die ze nodig hebben
// (scripts, opmaak, letters, het logo). Afmelden wist de bewaarde pagina's (src/lib/offline.ts).
const PAGES = "roostr-paginas-v1";
const STATIC = "roostr-bestanden-v1";
const OFFLINE_PAGE = /^\/scholen\/[^/]+\/mijn-dag(\/week)?$/;
const MAX_PAGES = 20;
// Zo lang wacht een pagina op het netwerk voor de bewaarde versie verschijnt (traag schoolwifi).
const NETWORK_WAIT_MS = 6000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("roostr-") && n !== PAGES && n !== STATIC).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && OFFLINE_PAGE.test(url.pathname)) {
    event.respondWith(page(request, url));
  } else if (url.pathname.startsWith("/_next/static/")) {
    // Bestanden met een vaste naam per versie: één keer ophalen volstaat.
    event.respondWith(fromCacheFirst(request));
  } else if (url.pathname.startsWith("/_next/image") || /\.(png|svg|woff2?)$/.test(url.pathname)) {
    event.respondWith(fromNetworkFirst(request));
  }
});

/** Eerst het netwerk (en de pagina bewaren), zonder verbinding de bewaarde versie. */
async function page(request, url) {
  const cache = await caches.open(PAGES);
  // De laatste versie van dit pad, voor als precies deze datum niet bewaard is.
  const latestKey = `${url.pathname}?laatst-bewaard`;
  const network = fetch(request).then(async (response) => {
    const type = response.headers.get("content-type") ?? "";
    if (response.ok && !response.redirected && type.includes("text/html")) {
      await cache.put(request, response.clone());
      await cache.put(latestKey, response.clone());
      await trim(cache);
    } else if (response.redirected && /^\/(login)?$/.test(new URL(response.url).pathname)) {
      // Niet (meer) aangemeld: niets meer bewaren.
      await caches.delete(PAGES);
    }
    return response;
  });
  const slow = new Promise((resolve) => setTimeout(() => resolve(null), NETWORK_WAIT_MS));
  try {
    const first = await Promise.race([network, slow]);
    if (first) return first;
  } catch {
    // Geen verbinding: hieronder de bewaarde versie.
  }
  const saved = (await cache.match(request)) ?? (await cache.match(latestKey));
  if (saved) return saved;
  try {
    return await network;
  } catch {
    return new Response(
      '<!doctype html><html lang="nl-BE"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Geen verbinding · Roostr</title>' +
        '<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#00195e">' +
        "<h1>Geen verbinding</h1><p>Deze pagina is nog niet op dit toestel bewaard. Open ze een keer met internet; daarna kan je ze ook zonder bekijken.</p></body></html>",
      { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }
}

async function trim(cache) {
  const keys = (await cache.keys()).filter((k) => !k.url.endsWith("?laatst-bewaard"));
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) await cache.delete(key);
}

// ignoreVary: afbeeldingen van Next variëren op Accept, en de pagina bewaart ze met een andere Accept dan <img>.
async function fromCacheFirst(request) {
  const cache = await caches.open(STATIC);
  const saved = await cache.match(request, { ignoreVary: true });
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function fromNetworkFirst(request) {
  const cache = await caches.open(STATIC);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const saved = await cache.match(request, { ignoreVary: true });
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = typeof data.title === "string" ? data.title : "Roostr";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "Er is een nieuwe melding.",
      icon: "/app-icon-192.png",
      badge: "/app-icon-192.png",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      data: { url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url === url);
      if (open) return open.focus();
      return self.clients.openWindow(url);
    }),
  );
});
