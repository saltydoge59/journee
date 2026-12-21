/// <reference lib="webworker" />
// Lets the app open with no connection: the app's own files, Clerk's scripts and photos are kept
// here. API responses are not: the app keeps its own copy of the data in IndexedDB, which also
// reflects edits made on this device (see src/lib/cache.ts and src/lib/outbox.ts).
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { clientsClaim } from "workbox-core";

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
// Take over open pages on first install, so photos can be saved for offline on the first visit.
// An update still waits for the reload the app offers (src/lib/register-sw.tsx): with an older
// version running, this only takes effect once that one is replaced.
clientsClaim();
// Sent by the toast's Reload button: take over now, and the page reloads into this version.
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

// Every page of the app is index.html. /api and /media belong to the server.
registerRoute(new NavigationRoute(createHandlerBoundToURL("/index.html"), { denylist: [/^\/api\//, /^\/media\//] }));

// Requested as CORS so the copy kept is readable and counts its real size against storage.
// Browsers count a no-CORS copy as several MB however small it is, which a photo library would
// run out of. A server that refuses CORS still answers the page, but nothing is kept.
// separate: for photos the CORS request adds ?cors. A CDN in front (Cloudflare's, for R2's custom
// domain) may hold a copy fetched without CORS headers for <img> and answer with it, which the
// browser would refuse. The photo server ignores the query; the copy here is kept under the plain URL.
async function cached(cacheName: string, request: Request, { refresh, separate }: { refresh: boolean; separate: boolean }): Promise<Response> {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request.url);
  const url = new URL(request.url);
  if (separate) url.searchParams.set("cors", "");
  const fromNetwork = fetch(url, { mode: "cors", credentials: "omit" }).then((res) => {
    if (res.ok) cache.put(request.url, res.clone());
    return res;
  });
  if (hit) {
    if (refresh) fromNetwork.catch(() => undefined);
    return hit;
  }
  try {
    return await fromNetwork;
  } catch {
    return fetch(request);
  }
}

// Clerk's sign-in scripts (clerk-js and @clerk/ui, and the files they load). The main script's URL
// names only a major version, so the copy kept is refreshed each time it's used online.
registerRoute(
  ({ url }) => url.origin !== self.location.origin && url.pathname.startsWith("/npm/@clerk/"),
  ({ request }) => cached("clerk-scripts", request, { refresh: true, separate: false })
);

// Photos and trip covers. Each upload gets a new URL, so a kept copy never needs refreshing.
// Production serves them from R2's custom domain; `npm run dev` from /media on the app's origin.
const MEDIA_ORIGINS = ["https://journee-media.curteisyang.uk"];
registerRoute(
  ({ url }) => MEDIA_ORIGINS.includes(url.origin) || (url.origin === self.location.origin && url.pathname.startsWith("/media/")),
  ({ request }) => cached("photos", request, { refresh: false, separate: true })
);
