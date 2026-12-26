import BlurFade from "@/components/ui/blur-fade"
import { IconArrowLeft, IconMapPin } from "@tabler/icons-react"
import { useSearchParams, useNavigate } from "react-router-dom"
import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { useSession } from "@/lib/session";
import { cachedLogs, cachedPhotos, cacheDayPhotos, cacheLog } from "@/lib/cache";
import { useAutosave } from "react-autosave";
import { getLog, getPhotos, deletePhotos } from "@/api"
import {
    newPhotoId, onPhotoSynced, outboxVersion, pendingLog, pendingPhotos, photoSending, queueLog, queuePhoto, removePhoto, retryPhoto,
    subscribe, syncState, type PhotoSave,
} from "@/lib/outbox";
import { resizeImage, photoTakenAt } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useOnline } from "@/hooks/use-online";
import Tiptap from "@/components/Tiptap";
import PhotoViewer from "@/components/PhotoViewer";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import PhotoGrid, { type PendingPhoto, type PhotosStatus } from "@/components/PhotoGrid";

// How long to wait for the server before opening this device's copy instead.
const SERVER_WAIT_MS = 5000;
// With no connection at all, fails at once rather than leaving it to the request.
const fromServerOrOffline = <T,>(request: () => Promise<T>) => (navigator.onLine ? request() : Promise.reject<T>(new Error("offline")));

type Draft = { title: string; loc: string; entry: string };
const asDraft = (log: { title?: string | null; location?: string | null; entry?: string | null } | null | undefined, day: number): Draft =>
    ({ title: log?.title || `Day ${day}`, loc: log?.location ?? "", entry: log?.entry ?? "" });
type Photo = { imageURL: string; taken_at: string | null };
// A photo being resized and read for its date, before it joins the outbox. failed: that went wrong.
type Preparing = { id: string; preview: string; file: File; failed?: string };

// Same order the server returns: oldest shot first, undated last in the order added.
// Places a new upload among the photos already shown.
const placePhoto = (list: Photo[], photo: Photo) => {
    const i = photo.taken_at === null ? -1 : list.findIndex((p) => p.taken_at === null || p.taken_at > photo.taken_at!);
    return i === -1 ? [...list, photo] : [...list.slice(0, i), photo, ...list.slice(i)];
};

export default function Day() {
    const { userId } = useSession();
    const online = useOnline();
    const [searchParams] = useSearchParams();
    const trip_name = searchParams.get('trip')||"";
    const datestring = searchParams.get('day') || "";
    const day = Number(searchParams.get('num'));
    const navigate = useNavigate();
    const { toast } = useToast();

    const [draft, setDraft] = useState<Draft | null>(null);
    // This device's copy, shown read-only until the server answers or takes too long.
    const [copy, setCopy] = useState<Draft | null>(null);
    // Neither the server nor this device has the day.
    const [loadFailed, setLoadFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [initialEntry, setInitialEntry] = useState("");
    // Only for a failed write to this device; whether the server has it comes from the outbox.
    const [saveError, setSaveError] = useState(false);
    const sync = useSyncExternalStore(subscribe, () => syncState(trip_name, day));
    const [photos, setPhotos] = useState<Photo[]>([]);
    // The list came from the server, so this device's copy can follow it.
    const [photosLoaded, setPhotosLoaded] = useState(false);
    const [photosStatus, setPhotosStatus] = useState<PhotosStatus>("loading");
    const [photosAttempt, setPhotosAttempt] = useState(0);
    // Deleted here, so a list the server sent before that doesn't bring them back.
    const deleted = useRef(new Set<string>());
    const [preparing, setPreparing] = useState<Preparing[]>([]);
    // This day's photos waiting in the outbox (src/lib/outbox.ts): kept on this device until uploaded.
    const [queued, setQueued] = useState<PhotoSave[]>([]);
    const outboxChanged = useSyncExternalStore(subscribe, outboxVersion);
    // The photo open in the viewer, by URL: its position shifts as photos are added or deleted.
    const [viewing, setViewing] = useState<string | null>(null);
    const [dragging, setDragging] = useState(false);
    // Last-persisted draft; autosave skips when nothing differs, so just opening a day writes nothing.
    const saved = useRef("");

    useEffect(() => {
        if (!userId) return;
        let left = false; // another day, or the page was closed
        setLoadFailed(false);
        setCopy(null);
        (async () => {
            // A save still on this device is newer than anything else, so it wins. Otherwise the
            // server's copy, waited for so that newer text from another device isn't edited over
            // by mistake; meanwhile this device's copy can be read, and it opens for editing only if
            // the server can't be reached. With no copy here either, keep waiting for the server however long it takes.
            const local = await pendingLog(trip_name, day).catch(() => undefined);
            let log: { title?: string | null; location?: string | null; entry?: string | null } | null | undefined;
            if (!local) {
                const kept = cachedLogs(userId, trip_name).then((all) => all?.find((l) => l.day === day));
                // A copy with nothing in it isn't shown: there may be text on the server.
                kept.then((l) => { if (!left && l && (l.title || l.location || l.entry)) setCopy(asDraft(l, day)); });
                const fromServer = fromServerOrOffline(() => getLog({ day, trip_name }));
                try {
                    log = await Promise.race([
                        fromServer,
                        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timed out")), SERVER_WAIT_MS)),
                    ]);
                    if (log) cacheLog(userId, trip_name, { day, title: log.title ?? null, location: log.location ?? null, entry: log.entry ?? null });
                } catch (error) {
                    console.error("Error loading day; using this device's copy:", error);
                    log = (await kept) ?? (await fromServer);
                }
            }
            if (left) return;
            const loaded = local
                ? { title: local.title, loc: local.loc, entry: local.entry }
                : asDraft(log, day);
            saved.current = JSON.stringify(loaded);
            setInitialEntry(loaded.entry);
            setDraft(loaded);
        })().catch((error) => {
            console.error("Error loading day:", error);
            if (!left) setLoadFailed(true);
        });
        return () => { left = true; };
    }, [userId, day, trip_name, attempt]);

    // Photos on this device show at once; the server's list replaces them whenever it arrives. "No
    // photos" is only believed from the server, or once it can't be reached or is taking too long.
    useEffect(() => {
        if (!userId) return;
        let settled = false; // the server's list is in, or this page has moved on
        setPhotosStatus("loading");
        const kept = cachedPhotos(userId, trip_name).then((all) => all?.filter((p) => p.day === day).map(({ imageURL, taken_at }) => ({ imageURL, taken_at })));
        const showKept = (list: Photo[]) => {
            if (settled) return;
            setPhotos(list.filter((p) => !deleted.current.has(p.imageURL)));
            setPhotosStatus("ready");
        };
        kept.then((list) => list?.length && showKept(list));
        const timer = setTimeout(() => kept.then((list) => list && !list.length && showKept(list)), SERVER_WAIT_MS);
        fromServerOrOffline(() => getPhotos({ trip_name, start_day: day, end_day: -1 }) as Promise<Photo[]>).then(
            (rows) => {
                if (settled) return;
                settled = true;
                setPhotos(rows.filter((p) => !deleted.current.has(p.imageURL)));
                setPhotosLoaded(true);
                setPhotosStatus("ready");
            },
            async (error) => {
                console.error("Error loading photos; using this device's copy:", error);
                const list = await kept;
                if (settled) return;
                if (!list) setPhotosStatus("error");
                else if (!list.length) showKept(list);
            }
        );
        return () => { settled = true; clearTimeout(timer); };
    }, [userId, day, trip_name, photosAttempt]);

    // Keep this device's copy of the day's photos in step with what's shown: loaded, added or deleted.
    useEffect(() => {
        if (photosLoaded && userId) cacheDayPhotos(userId, trip_name, day, photos);
    }, [photos, photosLoaded, userId, trip_name, day]);

    const save = async (d: Draft | null) => {
        if (!d || !userId || JSON.stringify(d) === saved.current) return;
        try {
            const edited_at = new Date().toISOString();
            await queueLog({ trip_name, day, title: d.title, loc: d.loc, entry: d.entry, edited_at });
            cacheLog(userId, trip_name, { day, title: d.title, location: d.loc, entry: d.entry, edited_at });
            saved.current = JSON.stringify(d);
            setSaveError(false);
        } catch (error) {
            console.error("Error saving log on this device:", error);
            setSaveError(true);
        }
    };
    useAutosave({ data: draft, onSave: save, interval: 800 });
    // Switching apps on a phone often ends the page without warning: save now, not after the delay.
    const latest = useRef({ draft, save });
    latest.current = { draft, save };
    useEffect(() => {
        const onHide = () => {
            if (document.visibilityState === "hidden") latest.current.save(latest.current.draft);
        };
        document.addEventListener("visibilitychange", onHide);
        return () => document.removeEventListener("visibilitychange", onHide);
    }, []);

    useEffect(() => {
        if (userId) pendingPhotos(trip_name, day).then(setQueued, () => undefined);
    }, [outboxChanged, userId, trip_name, day]);

    // Previews of queued photos, made from the file kept on the device.
    const previews = useRef(new Map<string, string>());
    const previewOf = (p: PhotoSave) => {
        let url = previews.current.get(p.id);
        if (!url) previews.current.set(p.id, (url = URL.createObjectURL(p.file)));
        return url;
    };
    useEffect(() => {
        const ids = new Set(queued.map((p) => p.id));
        for (const [id, url] of previews.current) if (!ids.has(id)) { URL.revokeObjectURL(url); previews.current.delete(id); }
    }, [queued]);
    useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

    // Say once when the server refuses a queued photo; its tile keeps the reason and a retry.
    const toldFailed = useRef(new Set<string>());
    useEffect(() => {
        for (const p of queued) if (p.failed && !toldFailed.current.has(p.id)) {
            toldFailed.current.add(p.id);
            toast({ variant: "destructive", duration: 8000, title: `Couldn't add ${p.name}.`, description: p.failed });
        }
    }, [queued, toast]);

    // Once uploaded and saved, a queued photo joins the day's photos.
    useEffect(() => onPhotoSynced((p) => {
        if (p.trip_name !== trip_name || p.day !== day) return;
        setPhotos((list) => (list.some((x) => x.imageURL === p.imageURL) ? list : placePhoto(list, { imageURL: p.imageURL, taken_at: p.taken_at })));
    }), [trip_name, day]);

    // Each file gets a tile at once. It's resized and its date read here, which works offline, then
    // it waits in the outbox until it's uploaded: right away when online, or once back online.
    const prepare = async (u: Preparing) => {
        setPreparing((p) => p.map((t) => (t.id === u.id ? { ...t, failed: undefined } : t)));
        try {
            const [small, taken_at] = await Promise.all([resizeImage(u.file), photoTakenAt(u.file)]);
            await queuePhoto({ id: u.id, trip_name, day, name: small.name, file: small, taken_at });
            setPreparing((p) => p.filter((t) => t.id !== u.id));
            URL.revokeObjectURL(u.preview);
        } catch (error) {
            console.error("Error keeping photo on this device:", error);
            const reason = `Couldn't keep it on this device: ${((error instanceof Error && error.message) || String(error)).slice(0, 200)}`;
            setPreparing((p) => p.map((t) => (t.id === u.id ? { ...t, failed: reason } : t)));
            toast({ variant: "destructive", duration: 8000, title: `Couldn't add ${u.file.name}.`, description: reason });
        }
    };

    const addPhotos = (files: File[]) => {
        if (!userId) return;
        for (const file of files.filter((f) => !f.type.startsWith("image/"))) {
            toast({ variant: "destructive", duration: 8000, title: `Couldn't add ${file.name}.`, description: `Not recognised as an image (type: ${file.type || "unknown"}).` });
        }
        for (const file of files.filter((f) => f.type.startsWith("image/"))) {
            const u: Preparing = { id: newPhotoId(), file, preview: URL.createObjectURL(file) };
            setPreparing((p) => [...p, u]);
            prepare(u);
        }
    };

    const retryUpload = (id: string) => {
        const u = preparing.find((t) => t.id === id);
        if (u) {
            if (u.failed) prepare(u);
        } else retryPhoto(id);
    };

    const dismissUpload = (id: string) => {
        const u = preparing.find((t) => t.id === id);
        if (u) {
            setPreparing((p) => p.filter((t) => t.id !== id));
            URL.revokeObjectURL(u.preview);
        } else removePhoto(id);
    };

    const preparingIds = new Set(preparing.map((p) => p.id));
    const pending: PendingPhoto[] = [
        ...preparing.map(({ id, preview, failed }) => ({ id, preview, failed })),
        ...queued
            .filter((p) => !preparingIds.has(p.id))
            .map((p) => ({ id: p.id, preview: previewOf(p), failed: p.failed, waiting: !p.failed && !photoSending(p.id) })),
    ];

    // Goes from the page at once, and comes back if the server can't delete it.
    const deletePhoto = async (imageURL: string) => {
        const index = photos.findIndex((p) => p.imageURL === imageURL);
        if (index === -1) return;
        const photo = photos[index];
        const next = photos[index + 1] ?? photos[index - 1];
        deleted.current.add(imageURL);
        setPhotos((list) => list.filter((p) => p.imageURL !== imageURL));
        // On to the photo that takes its place; close when none are left.
        setViewing((v) => (v === imageURL ? next?.imageURL ?? null : v));
        try {
            await deletePhotos({ trip_name, day, imageURL });
            toast({ duration: 2000, title: "Photo deleted." });
        } catch (error) {
            console.error("Error deleting photo:", error);
            deleted.current.delete(imageURL);
            setPhotos((list) => (list.some((p) => p.imageURL === imageURL) ? list : [...list.slice(0, index), photo, ...list.slice(index)]));
            toast({ variant: "destructive", title: "Couldn't delete the photo." });
        }
    };

    const shown = draft ?? copy;
    const readOnly = !draft;

    const urls = photos.map((p) => p.imageURL);
    const viewerIndex = viewing === null ? -1 : urls.indexOf(viewing);
    const filesFrom = (list?: FileList | null) => Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));

    return(
        <div
            className="w-full"
            onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(true); } }}
            onDragLeave={(e) => { if (!e.relatedTarget) setDragging(false); }}
            onDrop={(e) => {
                setDragging(false);
                if (e.defaultPrevented) return; // the editor already took it
                e.preventDefault();
                addPhotos(filesFrom(e.dataTransfer.files));
            }}
            onPaste={(e) => {
                const files = filesFrom(e.clipboardData.files);
                if (e.defaultPrevented || !files.length) return;
                addPhotos(files);
            }}
        >
            {dragging && (
                <div className="pointer-events-none fixed inset-3 z-40 flex items-center justify-center rounded-lg border-2 border-dashed border-[hsl(var(--seal))] bg-background/60">
                    <p className="font-mono-label text-xs uppercase text-foreground">Drop to add photos</p>
                </div>
            )}
            <BlurFade inView>
                <div className="mx-auto max-w-2xl px-5 pt-6 sm:px-8" style={{minHeight:"calc(100vh - 90px)"}}>
                    <div className="flex items-center justify-between">
                        <button className="font-mono-label flex items-center gap-1 text-xs uppercase text-muted-foreground hover:text-foreground" onClick={() => navigate(-1)}>
                            <IconArrowLeft className="h-4 w-4"/> Back
                        </button>
                        <p aria-live="polite" className="font-mono-label text-[11px] uppercase text-muted-foreground">
                            {!draft ? (copy ? "Read only · checking for changes…" : "") : saveError ? "Not saved — retrying on next edit" : sync === "sending" ? "Saving…" : pending.some((p) => !p.failed && !p.waiting) ? "Uploading…" : sync === "waiting" || pending.some((p) => p.waiting) ? "Saved on this device" : "Saved"}
                        </p>
                    </div>

                    {!shown && (loadFailed ? (
                        <EmptyState
                            title={online ? "Couldn't load this day." : "You're offline, and this day isn't saved on this device yet."}
                            actionText="Try again"
                            onAction={() => setAttempt((n) => n + 1)}
                        />
                    ) : (
                        <div className="h-[60vh]"><LoadingState label="Opening this day" /></div>
                    ))}
                    {shown && (
                    <div className="mt-12 pb-24">
                        <p className="font-mono-label text-xs uppercase text-muted-foreground">
                            Day {day} · {new Date(datestring).toDateString()}
                        </p>
                        <input
                            aria-label="Title"
                            className="font-serif-display mt-2 w-full bg-transparent text-4xl leading-tight placeholder:text-muted-foreground/40 focus:outline-none sm:text-5xl"
                            placeholder="Untitled"
                            readOnly={readOnly}
                            value={shown.title}
                            onChange={(e) => setDraft((d) => d && { ...d, title: e.target.value })}
                        />
                        <label className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
                            <IconMapPin className="h-4 w-4 shrink-0"/>
                            <input
                                aria-label="Location"
                                className="w-full bg-transparent placeholder:text-muted-foreground/50 focus:text-foreground focus:outline-none"
                                placeholder={readOnly ? "" : "Add a location"}
                                readOnly={readOnly}
                                value={shown.loc}
                                onChange={(e) => setDraft((d) => d && { ...d, loc: e.target.value })}
                            />
                        </label>
                        <hr className="my-8 border-border/60"/>
                        {/* A new editor if the server's text differs, so undo can't bring the old copy back. */}
                        <Tiptap
                            key={draft ? initialEntry : shown.entry}
                            content={draft ? initialEntry : shown.entry}
                            editable={!readOnly}
                            onChange={(entry) => setDraft((d) => d && { ...d, entry })}
                            onFiles={addPhotos}
                        />
                        <hr className="my-10 border-border/60"/>
                        <PhotoGrid photos={urls} status={photosStatus} onReload={() => setPhotosAttempt((n) => n + 1)} pending={pending} onOpen={(i) => setViewing(urls[i])} onAdd={addPhotos} onRetry={retryUpload} onDismiss={dismissUpload}/>
                    </div>
                    )}
                </div>
            </BlurFade>
            <PhotoViewer
                photos={urls}
                index={viewerIndex === -1 ? null : viewerIndex}
                onClose={() => setViewing(null)}
                onNavigate={(i) => setViewing(urls[i])}
                onDelete={online ? deletePhoto : undefined}
            />
        </div>
    )
}
