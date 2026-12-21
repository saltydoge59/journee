// This device's copy of the user's trips, day entries and photo lists, so they can be read
// offline. Pages show it when the server can't be reached, and every trip is saved here in the
// background whenever the app opens online (saveTripsForOffline). Photos themselves are kept by
// the service worker (src/sw.ts); this only asks for them.
import { createStore, del, get, keys, set, type UseStore } from "idb-keyval";
import { getAllLogs, getPhotos } from "@/api";
import { hasPending, onPhotoSynced, pendingLogs } from "@/lib/outbox";

export type Trip = { trip_name: string; image_url: string | null; start_date: string; end_date: string };
export type Log = { day: number; title: string | null; entry: string | null; location: string | null; edited_at?: string | null };
export type Photo = { day: number; imageURL: string; taken_at: string | null };

const cacheDb = (userId: string) => `journee-cache-${userId}`;
const stores = new Map<string, UseStore>();
const storeFor = (userId: string) => {
  let s = stores.get(userId);
  if (!s) stores.set(userId, (s = createStore(cacheDb(userId), "cache")));
  return s;
};

// Reads and writes never throw: without the copy the app works as it did before, online only.
export const cachedTrips = (userId: string) => get<Trip[]>(["trips"], storeFor(userId)).catch(() => undefined);
export const cachedLogs = (userId: string, trip: string) => get<Log[]>(["logs", trip], storeFor(userId)).catch(() => undefined);
export const cachedPhotos = (userId: string, trip: string) => get<Photo[]>(["photos", trip], storeFor(userId)).catch(() => undefined);

export const cacheTrips = (userId: string, trips: Trip[]) => set(["trips"], trips, storeFor(userId)).catch(() => undefined);
export const cacheLogs = (userId: string, trip: string, logs: Log[]) => set(["logs", trip], logs, storeFor(userId)).catch(() => undefined);
export const cachePhotos = (userId: string, trip: string, photos: Photo[]) => set(["photos", trip], photos, storeFor(userId)).catch(() => undefined);

// Replaces one day's entry in the copy, e.g. after it's edited here.
export async function cacheLog(userId: string, trip: string, log: Log) {
  const logs = (await cachedLogs(userId, trip)) ?? [];
  const i = logs.findIndex((l) => l.day === log.day);
  await cacheLogs(userId, trip, i === -1 ? [...logs, log].sort((a, b) => a.day - b.day) : logs.map((l, j) => (j === i ? { ...l, ...log } : l)));
}

// A photo added offline reaches the trip's list here once it's on the server, whether or not its
// day is open.
onPhotoSynced(async (p, userId) => {
  const all = (await cachedPhotos(userId, p.trip_name)) ?? [];
  if (all.some((x) => x.imageURL === p.imageURL)) return;
  await cachePhotos(userId, p.trip_name, [...all, { day: p.day, imageURL: p.imageURL, taken_at: p.taken_at }]);
});

// Replaces one day's photos in the trip's list.
export async function cacheDayPhotos(userId: string, trip: string, day: number, photos: Omit<Photo, "day">[]) {
  const all = ((await cachedPhotos(userId, trip)) ?? []).filter((p) => p.day !== day);
  await cachePhotos(userId, trip, [...all, ...photos.map((p) => ({ ...p, day }))].sort((a, b) => a.day - b.day));
}

// The server's entries for a trip, with any edits still waiting to send laid over them: those are
// newer than what the server has.
export async function withPending(trip: string, logs: Log[]): Promise<Log[]> {
  const waiting = await pendingLogs(trip).catch(() => []);
  return logs.map((l) => {
    const p = waiting.find((w) => w.day === l.day);
    return p ? { ...l, title: p.title, location: p.loc, entry: p.entry, edited_at: p.edited_at } : l;
  });
}

let saving: Promise<void> | null = null;

// Saves every trip's entries and photo lists here, then the photos themselves, newest trip
// first. Runs once per app start, in the background, until it gets through once.
export function saveTripsForOffline(userId: string, trips: Trip[]) {
  saving ??= (async () => {
    const urls: string[] = [];
    for (const t of trips) {
      try {
        const [logs, photos] = await Promise.all([getAllLogs({ trip_name: t.trip_name }), getPhotos({ trip_name: t.trip_name, start_day: 0, end_day: 1e6 })]);
        await cacheLogs(userId, t.trip_name, await withPending(t.trip_name, logs ?? []));
        await cachePhotos(userId, t.trip_name, photos ?? []);
        if (t.image_url) urls.push(t.image_url);
        urls.push(...(photos as Photo[]).map((p) => p.imageURL));
      } catch {
        saving = null; // offline or failing: the next visit to Trips tries again
        return;
      }
    }
    // Drop trips deleted since they were saved here.
    const names = new Set(trips.map((t) => t.trip_name));
    const s = storeFor(userId);
    for (const k of await keys<[string, string]>(s).catch(() => [])) {
      if (Array.isArray(k) && (k[0] === "logs" || k[0] === "photos") && !names.has(k[1])) await del(k, s).catch(() => undefined);
    }
    await savePhotos(urls);
  })();
}

// Asking for a photo through the service worker keeps a copy. Asked for as CORS: if the photo
// server refuses that, nothing can be kept, so after 3 refusals in a row stop rather than
// download every photo for nothing. The next app start tries again.
async function savePhotos(urls: string[]) {
  const kept = await caches.open("photos").catch(() => null);
  if (!kept || !navigator.serviceWorker?.controller) return;
  const todo: string[] = [];
  for (const u of urls) if (!(await kept.match(u))) todo.push(u);
  let failedInARow = 0;
  const next = async (): Promise<void> => {
    const u = todo.shift();
    if (!u || failedInARow >= 3) return;
    try {
      const res = await fetch(u, { mode: "cors", credentials: "omit" });
      failedInARow = 0;
      if (!res.ok) console.warn(`Couldn't save photo for offline (HTTP ${res.status}): ${u}`);
    } catch {
      if (++failedInARow === 3) console.warn("Photos can't be saved for offline: the photo server refused CORS requests, or the connection dropped.");
    }
    return next();
  };
  await Promise.all([next(), next(), next()]);
}

// After signing out: removes this user's copy from the device, except saves still waiting to send.
export async function clearLocalData(userId: string) {
  stores.delete(userId);
  indexedDB.deleteDatabase(cacheDb(userId));
  await caches.delete("photos").catch(() => undefined);
  if (!(await hasPending(userId).catch(() => true))) indexedDB.deleteDatabase(`journee-outbox-${userId}`);
}
