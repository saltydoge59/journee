// Where photos and trip covers are served from, and so which ones the service worker (src/sw.ts)
// keeps for offline: R2's custom domain in production, /media on the app's origin in `npm run dev`.
// Anything else (old r2.dev links) only shows online.
const MEDIA_ORIGINS = ["https://journee-media.curteisyang.uk"];

export function keptForOffline(url: URL, appOrigin: string) {
  return MEDIA_ORIGINS.includes(url.origin) || (url.origin === appOrigin && url.pathname.startsWith("/media/"));
}

// Added to a photo's URL by the app when it saves the photo itself (src/lib/cache.ts); the service
// worker leaves such requests alone. The photo server ignores the query.
export const SAVING_PARAM = "cors";
