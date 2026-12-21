// Day entries and photos are saved on the device first, then sent to the server from here. Each
// waits in IndexedDB until the server has it, so what's written or added offline, or while a
// request fails, survives closing the app. One entry save per day: a newer edit replaces the one
// waiting. Photos wait one by one, resized, until uploaded and saved.
import { createStore, del, entries, get, keys, promisifyRequest, set, type UseStore } from "idb-keyval";

export type LogSave = { trip_name: string; day: number; title: string; loc: string; entry: string; edited_at: string };
// A photo to add to a day. imageURL is set once the file is uploaded, so a retry only saves it.
// failed: the server refused it for good (too large, say); it stays until retried or removed.
export type PhotoSave = {
  id: string;
  trip_name: string;
  day: number;
  name: string;
  file: Blob;
  taken_at: string | null;
  imageURL?: string;
  failed?: string;
};
// sending: on its way. waiting: not sent yet (offline, or the last try failed). Absent: on the server.
export type SyncState = "sending" | "waiting";

type Key = ["log", string, number];
type PhotoKey = ["photo", string];
const photoKey = (photoId: string): PhotoKey => ["photo", photoId];
const keyOf = (trip_name: string, day: number): Key => ["log", trip_name, day];
const id = (trip_name: string, day: number) => JSON.stringify([trip_name, day]);

const outboxDb = (userId: string) => `journee-outbox-${userId}`;
let store: UseStore | null = null;
let currentUser: string | null = null;
let getToken: () => Promise<string | null> = async () => null;
const states = new Map<string, SyncState>();
const listeners = new Set<() => void>();
// Goes up on every change, so a page can tell when to read the outbox again.
let version = 0;
const changed = () => {
  version++;
  listeners.forEach((l) => l());
};
const setState = (k: string, s: SyncState | undefined) => {
  if (s) states.set(k, s);
  else states.delete(k);
  changed();
};

// One store per user, so a different account on this device never sends another's saves.
export function startSync(userId: string, tokenFn: () => Promise<string | null>) {
  getToken = tokenFn;
  if (store && currentUser === userId) return;
  currentUser = userId;
  store = createStore(outboxDb(userId), "outbox");
  states.clear();
  // Saves left from an earlier visit show as waiting until they're sent.
  entries<Key, LogSave>(store).then((rows) => {
    for (const [k] of rows) if (k[0] === "log") setState(id(k[1], k[2]), "waiting");
    changed();
    flush();
  });
}

export async function queueLog(save: LogSave) {
  if (!store) throw new Error("Sync not started");
  await set(keyOf(save.trip_name, save.day), save, store);
  setState(id(save.trip_name, save.day), "waiting");
  flush();
}

// A save for this day that hasn't reached the server. It's newer than the server's copy.
export async function pendingLog(trip_name: string, day: number): Promise<LogSave | undefined> {
  return store ? get<LogSave>(keyOf(trip_name, day), store) : undefined;
}

// Every save for this trip that hasn't reached the server.
export async function pendingLogs(trip_name: string): Promise<LogSave[]> {
  if (!store) return [];
  return (await entries<Key, LogSave>(store)).filter(([k]) => k[0] === "log" && k[1] === trip_name).map(([, v]) => v);
}

// Whether this user has writing or photos on the device the server doesn't: waiting to send, or
// refused and kept aside. Works whether or not sync has started.
export async function hasPending(userId: string): Promise<boolean> {
  const s = userId === currentUser && store ? store : createStore(outboxDb(userId), "outbox");
  return (await keys<IDBValidKey[]>(s)).some((k) => k[0] === "log" || k[0] === "unsent" || k[0] === "photo");
}

export async function queuePhoto(photo: PhotoSave) {
  if (!store) throw new Error("Sync not started");
  await set(photoKey(photo.id), photo, store);
  changed();
  flush();
}

// A photo id that sorts by when it was made (the time in ms, then random), so photos wait, show and
// send in the order they were added. Still 36 hex digits and dashes, as the upload route checks.
export function newPhotoId() {
  const t = Date.now().toString(16).padStart(12, "0");
  return `${t.slice(0, 8)}-${t.slice(8, 12)}${crypto.randomUUID().slice(13)}`;
}

// Writes the photo back only if it's still waiting: it may have been removed while it was sending.
function keepIfThere(p: PhotoSave, s: UseStore): Promise<boolean> {
  return s("readwrite", async (os) => {
    if (!(await promisifyRequest(os.getKey(photoKey(p.id))))) return false;
    await promisifyRequest(os.put(p, photoKey(p.id)));
    return true;
  });
}

// The day's photos still on this device, in the order they were added.
export async function pendingPhotos(trip_name: string, day: number): Promise<PhotoSave[]> {
  if (!store) return [];
  return (await entries<PhotoKey, PhotoSave>(store)).filter(([k, v]) => k[0] === "photo" && v.trip_name === trip_name && v.day === day).map(([, v]) => v);
}

export const photoSending = (photoId: string) => states.get(photoId) === "sending";

export async function removePhoto(photoId: string) {
  if (!store) return;
  await del(photoKey(photoId), store);
  changed();
}

export async function retryPhoto(photoId: string) {
  if (!store) return;
  const p = await get<PhotoSave>(photoKey(photoId), store);
  if (p) await set(photoKey(photoId), { ...p, failed: undefined }, store);
  changed();
  flush();
}

type PhotoSynced = (photo: PhotoSave & { imageURL: string }, userId: string) => void;
const syncedListeners = new Set<PhotoSynced>();
// Called when a photo has been uploaded and saved, with its URL on the server.
export function onPhotoSynced(listener: PhotoSynced) {
  syncedListeners.add(listener);
  return () => void syncedListeners.delete(listener);
}

export const outboxVersion = () => version;

export function syncState(trip_name: string, day: number): SyncState | undefined {
  return states.get(id(trip_name, day));
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// Removes the save only if it's still the one that was sent: an edit made while the request was
// out has replaced it and must still go. Read and delete in one transaction so that can't race.
const removeIfSent = (key: Key, sent: LogSave, s: UseStore) =>
  s("readwrite", (os) => {
    const req = os.get(key);
    req.onsuccess = () => {
      if ((req.result as LogSave | undefined)?.edited_at === sent.edited_at) os.delete(key);
    };
    return promisifyRequest(os.transaction);
  });

// Kept apart, not deleted, when the server can't take a save (its day no longer exists, or it was
// rejected), so the text isn't destroyed. Nothing reads these yet.
const setAside = (key: Key, save: LogSave, s: UseStore) => set(["unsent", key[1], key[2], save.edited_at], save, s);

type Outcome = "done" | "retry" | "reject";

// A request to the server with a fresh Clerk token when one can be had. null: it never arrived
// (offline, timed out, or no route to the server).
async function request(path: string, init: RequestInit, timeoutMs = 30000): Promise<Response | null> {
  let token: string | null = null;
  try {
    // Clerk retries a token request for minutes when it can't reach its servers; don't wait that long.
    token = await Promise.race([getToken(), new Promise<null>((r) => setTimeout(() => r(null), 5000))]);
  } catch {
    // Clerk can't refresh offline; the session cookie may still do.
  }
  try {
    return await fetch(path, {
      ...init,
      headers: { ...init.headers, ...(token && { Authorization: `Bearer ${token}` }) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return null;
  }
}

// Signed out, rate limited or a server fault: worth trying again. Other refusals won't change.
const retryable = (res: Response) => res.status === 401 || res.status === 408 || res.status === 429 || res.status >= 500;

async function send(save: LogSave): Promise<Outcome> {
  const res = await request("/api/logs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(save) });
  if (!res) return "retry";
  if (res.ok) {
    const body = (await res.json().catch(() => ({}))) as { applied?: boolean; reason?: string };
    if (body.applied === false) console.warn(`Save for ${save.trip_name} day ${save.day} not applied: ${body.reason}`);
    return body.reason === "missing" ? "reject" : "done"; // "stale": newer text is on the server
  }
  return retryable(res) ? "retry" : "reject";
}

const why = async (res: Response) => {
  if (res.status === 413) return "Too large to upload";
  const text = (await res.text().catch(() => "")).trim();
  return text && !text.startsWith("<") ? text.slice(0, 200) : `HTTP ${res.status}`;
};

// Uploads the file (unless an earlier try did), then saves it to the day. Its id names the
// upload, so sending it again after a lost answer neither stores the file nor adds the photo twice.
async function sendPhoto(p: PhotoSave, s: UseStore): Promise<"done" | "retry" | "failed"> {
  if (!p.imageURL) {
    const form = new FormData();
    form.append("file", new File([p.file], p.name, { type: p.file.type }));
    form.append("bucketName", "photos");
    form.append("trip_name", p.trip_name);
    form.append("day", String(p.day));
    form.append("upload_id", p.id);
    // A few hundred KB to a few MB, possibly over a slow mobile connection.
    const res = await request("/api/upload", { method: "POST", body: form }, 180000);
    if (!res) return "retry";
    if (!res.ok) {
      if (retryable(res)) return "retry";
      await keepIfThere({ ...p, failed: `Upload failed: ${await why(res)}` }, s);
      return "failed";
    }
    const { imageURL } = (await res.json()) as { imageURL: string };
    p = { ...p, imageURL };
    if (!(await keepIfThere(p, s))) return "done"; // removed meanwhile: don't add it to the day
  } else if (!(await get(photoKey(p.id), s))) return "done";
  const res = await request("/api/photos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trip_name: p.trip_name, day: p.day, imageURL: p.imageURL, taken_at: p.taken_at }),
  });
  if (!res) return "retry";
  if (!res.ok) {
    if (retryable(res)) return "retry";
    await keepIfThere({ ...p, failed: `Saving failed: ${await why(res)}` }, s);
    return "failed";
  }
  // The file is already here, so keep it for offline instead of downloading it again.
  caches
    .open("photos")
    .then((c) => c.put(p.imageURL!, new Response(p.file, { headers: { "Content-Type": p.file.type || "image/jpeg" } })))
    .catch(() => undefined);
  await del(photoKey(p.id), s);
  const owner = currentUser!;
  syncedListeners.forEach((l) => l(p as PhotoSave & { imageURL: string }, owner));
  return "done";
}

let running: Promise<void> | null = null;
let again = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryDelay = 2000;

// Sends every waiting entry save, then every waiting photo, one at a time. Calls while it runs
// make it go round once more.
export function flush(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      const s = store;
      if (!s || !navigator.onLine) return; // the "online" event starts it again
      const rows = (await entries<Key, LogSave>(s)).filter(([k]) => k[0] === "log");
      for (const [key, save] of rows) {
        const k = id(key[1], key[2]);
        setState(k, "sending");
        const outcome = await send(save);
        if (s !== store) return; // signed in as someone else meanwhile
        if (outcome === "retry") {
          setState(k, "waiting");
          clearTimeout(retryTimer);
          retryTimer = setTimeout(flush, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 60000);
          return; // the rest would most likely fail the same way
        }
        if (outcome === "reject") await setAside(key, save, s);
        await removeIfSent(key, save, s);
        const left = await get<LogSave>(key, s);
        setState(k, left ? "waiting" : undefined);
        if (left) again = true;
      }
      const photos = (await entries<PhotoKey, PhotoSave>(s)).filter(([k, v]) => k[0] === "photo" && !v.failed);
      for (const [key, photo] of photos) {
        if (!(await get(key, s))) continue; // removed while earlier ones were sending
        setState(photo.id, "sending");
        const outcome = await sendPhoto(photo, s);
        if (s !== store) return;
        setState(photo.id, undefined);
        if (outcome === "retry") {
          clearTimeout(retryTimer);
          retryTimer = setTimeout(flush, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 60000);
          return;
        }
      }
      retryDelay = 2000;
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") flush();
  });
}
