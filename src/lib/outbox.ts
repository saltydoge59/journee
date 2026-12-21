// Day entries are saved on the device first, then sent to the server from here. A save waits in
// IndexedDB until the server has it, so text written offline, or while a request fails, survives
// closing the app. One save per day: a newer edit replaces the one waiting.
import { createStore, entries, get, keys, promisifyRequest, set, type UseStore } from "idb-keyval";

export type LogSave = { trip_name: string; day: number; title: string; loc: string; entry: string; edited_at: string };
// sending: on its way. waiting: not sent yet (offline, or the last try failed). Absent: on the server.
export type SyncState = "sending" | "waiting";

type Key = ["log", string, number];
const keyOf = (trip_name: string, day: number): Key => ["log", trip_name, day];
const id = (trip_name: string, day: number) => JSON.stringify([trip_name, day]);

const outboxDb = (userId: string) => `journee-outbox-${userId}`;
let store: UseStore | null = null;
let currentUser: string | null = null;
let getToken: () => Promise<string | null> = async () => null;
const states = new Map<string, SyncState>();
const listeners = new Set<() => void>();
const setState = (k: string, s: SyncState | undefined) => {
  if (s) states.set(k, s);
  else states.delete(k);
  listeners.forEach((l) => l());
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

// Whether this user has text on the device the server doesn't: saves waiting to send, or ones
// it refused and that were kept aside. Works whether or not sync has started.
export async function hasPending(userId: string): Promise<boolean> {
  const s = userId === currentUser && store ? store : createStore(outboxDb(userId), "outbox");
  return (await keys<IDBValidKey[]>(s)).some((k) => k[0] === "log" || k[0] === "unsent");
}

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
async function send(save: LogSave): Promise<Outcome> {
  let token: string | null = null;
  try {
    // Clerk retries a token request for minutes when it can't reach its servers; don't wait that long.
    token = await Promise.race([getToken(), new Promise<null>((r) => setTimeout(() => r(null), 5000))]);
  } catch {
    // Clerk can't refresh offline; the session cookie may still do.
  }
  let res: Response;
  try {
    res = await fetch("/api/logs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(save),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return "retry"; // offline, timed out, or no route to the server
  }
  if (res.ok) {
    const body = (await res.json().catch(() => ({}))) as { applied?: boolean; reason?: string };
    if (body.applied === false) console.warn(`Save for ${save.trip_name} day ${save.day} not applied: ${body.reason}`);
    return body.reason === "missing" ? "reject" : "done"; // "stale": newer text is on the server
  }
  // Signed out, rate limited or a server fault: worth trying again. Other refusals won't change.
  return res.status === 401 || res.status === 408 || res.status === 429 || res.status >= 500 ? "retry" : "reject";
}

let running: Promise<void> | null = null;
let again = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryDelay = 2000;

// Sends every waiting save, one at a time. Calls while it runs make it go round once more.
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
