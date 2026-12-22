// This device's copy of the user's trips, day entries and photo lists, so they can be read
// offline. Pages show it when the server can't be reached, and every trip is saved here in the
// background while the app is open online (keepForOffline). Photos go in the "photos" cache, which
// the service worker (src/sw.ts) serves them from.
import { createStore, del, get, keys, set, type UseStore } from "idb-keyval";
import { getAllLogs, getPhotos, getTrips } from "@/api";
import { hasPending, onPhotoSynced, pendingLogs } from "@/lib/outbox";
import { keptForOffline, SAVING_PARAM } from "@/lib/media";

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

// How far saving every photo for offline has got. saving: downloading now. paused: stopped by a
// lost connection; it carries on by itself when the app is back online or reopened. full: the
// device has no room for more. done: every photo is here.
export type OfflinePhotos = { kept: number; total: number; state: "saving" | "paused" | "full" | "done" };
let progress: OfflinePhotos | null = null;
const progressListeners = new Set<() => void>();
const report = (p: OfflinePhotos | null) => {
  progress = p;
  progressListeners.forEach((l) => l());
};
export const offlinePhotos = () => progress;
export function onOfflinePhotos(listener: () => void) {
  progressListeners.add(listener);
  return () => void progressListeners.delete(listener);
}

let owner: string | null = null;
let latest: Trip[] | null = null; // the trips list as the Trips page last got it
let dataSaved = false; // entries and photo lists saved since the app opened, or since latest changed
let running: Promise<void> | null = null;
let again = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryDelay = 60000;

// Keeps every trip's entries, photo lists and photos on this device, for the signed-in user. Called
// when the app opens; it then carries on by itself while the app is open, and picks up where it
// left off after a lost connection or when the app is opened again.
export function keepForOffline(userId: string) {
  if (owner !== userId) {
    owner = userId;
    latest = null;
    dataSaved = false;
    report(null);
  }
  resume();
}

// The Trips page passes the list it got, so a trip added or changed elsewhere is saved too.
export function saveTripsForOffline(userId: string, trips: Trip[]) {
  if (owner !== userId) return keepForOffline(userId);
  latest = trips;
  dataSaved = false;
  resume();
}

function resume() {
  clearTimeout(retryTimer);
  if (running) {
    again = true;
    return;
  }
  running = (async () => {
    do {
      again = false;
      await saveAll();
    } while (again);
  })().finally(() => (running = null));
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => owner && resume());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && owner && progress?.state !== "done" && progress?.state !== "full") resume();
  });
}

const paused = () => {
  if (progress) report({ ...progress, state: "paused" });
  // Online but failing (a dropped connection): try again while the app is open, after a minute,
  // then less often up to every 30 minutes, in case it's lasting (the photo server refusing CORS).
  if (navigator.onLine) {
    retryTimer = setTimeout(() => owner && resume(), retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30 * 60000);
  }
};

async function saveAll() {
  const userId = owner;
  if (!userId) return;
  if (!navigator.onLine) return countKept(userId);
  let trips = latest;
  try {
    trips ??= ((await getTrips()) ?? []) as Trip[];
    if (owner !== userId) return;
    if (!dataSaved) {
      for (const t of trips) {
        const [logs, photos] = await Promise.all([getAllLogs({ trip_name: t.trip_name }), getPhotos({ trip_name: t.trip_name, start_day: 0, end_day: 1e6 })]);
        if (owner !== userId) return;
        await cacheLogs(userId, t.trip_name, await withPending(t.trip_name, logs ?? []));
        await cachePhotos(userId, t.trip_name, photos ?? []);
      }
      await cacheTrips(userId, trips);
      // Drop trips deleted since they were saved here.
      const names = new Set(trips.map((t) => t.trip_name));
      const s = storeFor(userId);
      for (const k of await keys<[string, string]>(s).catch(() => [])) {
        if (Array.isArray(k) && (k[0] === "logs" || k[0] === "photos") && !names.has(k[1])) await del(k, s).catch(() => undefined);
      }
      dataSaved = true;
    }
  } catch {
    return countKept(userId);
  }
  await savePhotos(userId, await photoUrls(userId, trips));
}

// Every cover and photo this device can keep, newest trip first (the server's order).
async function photoUrls(userId: string, trips: Trip[]) {
  const urls: string[] = [];
  for (const t of trips) {
    if (t.image_url) urls.push(t.image_url);
    urls.push(...((await cachedPhotos(userId, t.trip_name)) ?? []).map((p) => p.imageURL));
  }
  const keepable = urls.filter((u) => {
    try {
      return keptForOffline(new URL(u, location.href), location.origin);
    } catch {
      return false;
    }
  });
  return [...new Set(keepable)];
}

// Offline, or the server can't be reached: how many are here, from the copy on this device.
async function countKept(userId: string) {
  const trips = latest ?? (await cachedTrips(userId));
  const kept = await caches.open("photos").catch(() => null);
  if (trips && kept && owner === userId && !progress) {
    const urls = await photoUrls(userId, trips);
    let n = 0;
    for (const u of urls) if (await kept.match(u)) n++;
    if (owner === userId && !progress) report({ kept: n, total: urls.length, state: n === urls.length ? "done" : "paused" });
  }
  paused();
}

// Photos are fetched here, not through the service worker (it leaves ?cors requests alone), so a
// copy that couldn't be stored is noticed. Asked for as CORS: a copy the page can't read would
// count as several MB against storage however small it is. 3 at a time.
async function savePhotos(userId: string, urls: string[]) {
  const kept = await caches.open("photos").catch(() => null);
  if (!kept) return;
  const todo: string[] = [];
  for (const u of urls) if (!(await kept.match(u))) todo.push(u);
  let done = urls.length - todo.length;
  report({ kept: done, total: urls.length, state: todo.length ? "saving" : "done" });
  if (!todo.length) return;
  const halt: { why: "paused" | "full" | null } = { why: null };
  let failedInARow = 0;
  const next = async (): Promise<void> => {
    const u = todo.shift();
    if (!u || halt.why || owner !== userId) return;
    try {
      // Opening a day keeps its photos too (src/sw.ts), maybe since this list was made.
      if (await kept.match(u)) {
        done++;
        return next();
      }
      const url = new URL(u, location.href);
      url.searchParams.set(SAVING_PARAM, "");
      const res = await fetch(url, { mode: "cors", credentials: "omit" });
      failedInARow = 0;
      if (res.ok) {
        await kept.put(u, res);
        done++;
        retryDelay = 60000;
      } else {
        console.warn(`Couldn't save photo for offline (HTTP ${res.status}): ${u}`);
        done++; // missing on the server: nothing to keep, so it doesn't count as left to do
      }
      if (!halt.why) report({ kept: done, total: urls.length, state: "saving" });
    } catch (e) {
      if (e instanceof DOMException && e.name === "QuotaExceededError") halt.why = "full";
      else if (++failedInARow >= 3) halt.why = "paused"; // offline, or the photo server refused CORS
    }
    return next();
  };
  await Promise.all([next(), next(), next()]);
  if (owner !== userId) return;
  if (halt.why === "full") report({ kept: done, total: urls.length, state: "full" });
  else if (halt.why === "paused" || todo.length) paused();
  else report({ kept: done, total: urls.length, state: "done" });
}

// After signing out: removes this user's copy from the device, except saves still waiting to send.
export async function clearLocalData(userId: string) {
  if (owner === userId) {
    owner = null;
    report(null);
  }
  stores.delete(userId);
  indexedDB.deleteDatabase(cacheDb(userId));
  await caches.delete("photos").catch(() => undefined);
  if (!(await hasPending(userId).catch(() => true))) indexedDB.deleteDatabase(`journee-outbox-${userId}`);
}
