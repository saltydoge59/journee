import { useEffect, useRef, useState } from "react";
import { IconCloudUpload, IconPhotoOff, IconPlus, IconRefresh, IconX } from "@tabler/icons-react";
import { useOnline } from "@/hooks/use-online";
import ClipLoader from "react-spinners/ClipLoader";

// A photo not on the server yet. failed: why it was refused. waiting: kept on this device until
// there's a connection. Neither: being prepared or uploaded.
export type PendingPhoto = { id: string; preview: string; failed?: string; waiting?: boolean };

// Apple Photos-style library grid: square crops, hairline gaps, every photo shown.
export default function PhotoGrid({ photos, pending, onOpen, onAdd, onRetry, onDismiss }: {
  photos: string[];
  pending: PendingPhoto[];
  onOpen: (index: number) => void;
  onAdd: (files: File[]) => void;
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const count = photos.length + pending.length;
  const online = useOnline();
  // Photos that didn't load: offline, those not saved on this device yet.
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const markBroken = (src: string) => setBroken((b) => new Set(b).add(src));
  useEffect(() => {
    if (online) setBroken(new Set()); // try them again
  }, [online]);

  return (
    <section aria-label="Photos">
      <input
        ref={input}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={(e) => { onAdd(Array.from(e.target.files ?? [])); e.target.value = ""; }}
      />
      <p className="font-mono-label mb-3 text-xs uppercase text-muted-foreground">
        Photos{count > 0 && ` · ${count}`}
      </p>

      {count === 0 ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-border py-10 text-sm text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
        >
          <IconPlus className="h-4 w-4" /> Add photos, or drop them anywhere on the page
        </button>
      ) : (
        <div className="grid grid-cols-3 gap-0.5 overflow-hidden rounded-md sm:grid-cols-4">
          {photos.map((src, i) => (
            <button key={src} type="button" aria-label={`Open photo ${i + 1}`} onClick={() => onOpen(i)} className="aspect-square overflow-hidden bg-secondary">
              {broken.has(src) ? (
                <span className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-[10px] leading-tight text-muted-foreground">
                  <IconPhotoOff className="h-5 w-5" aria-hidden />
                  {online ? "Couldn't load" : "Not saved on this device"}
                </span>
              ) : (
                <img src={src} alt="" loading="lazy" onError={() => markBroken(src)} className="h-full w-full object-cover transition-transform duration-300 hover:scale-105" />
              )}
            </button>
          ))}
          {pending.map((p) =>
            p.failed ? (
              <div key={p.id} className="relative aspect-square bg-secondary">
                <img src={p.preview} alt="" className="h-full w-full object-cover opacity-50 grayscale" />
                <button
                  type="button"
                  title={p.failed}
                  aria-label={`${p.failed}. Retry`}
                  onClick={() => onRetry(p.id)}
                  className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 text-white transition-colors hover:bg-black/55"
                >
                  <IconRefresh className="h-6 w-6" />
                  <span className="font-mono-label text-[10px] uppercase tracking-wide">Failed · Retry</span>
                </button>
                <button
                  type="button"
                  aria-label="Remove failed photo"
                  onClick={() => onDismiss(p.id)}
                  className="absolute right-1 top-1 rounded-sm bg-black/50 p-0.5 text-white/80 hover:bg-black/70 hover:text-white"
                >
                  <IconX className="h-4 w-4" />
                </button>
              </div>
            ) : p.waiting ? (
              <div key={p.id} className="relative aspect-square bg-secondary">
                <img src={p.preview} alt="" className="h-full w-full object-cover opacity-60" />
                <span
                  title="Saved on this device. It uploads when you're back online."
                  className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/45 py-1 text-white"
                >
                  <IconCloudUpload className="h-3.5 w-3.5" aria-hidden />
                  <span className="font-mono-label text-[10px] uppercase tracking-wide">Waiting to upload</span>
                </span>
                <button
                  type="button"
                  aria-label="Remove photo waiting to upload"
                  onClick={() => onDismiss(p.id)}
                  className="absolute right-1 top-1 rounded-sm bg-black/50 p-0.5 text-white/80 hover:bg-black/70 hover:text-white"
                >
                  <IconX className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div key={p.id} className="relative aspect-square bg-secondary">
                <img src={p.preview} alt="" className="h-full w-full object-cover opacity-40" />
                <span className="absolute inset-0 flex items-center justify-center">
                  <ClipLoader color="hsl(var(--foreground))" size={18} aria-label="Uploading" />
                </span>
              </div>
            )
          )}
          <button
            type="button"
            aria-label="Add photos"
            onClick={() => input.current?.click()}
            className="flex aspect-square items-center justify-center bg-secondary/50 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <IconPlus className="h-6 w-6" />
          </button>
        </div>
      )}
    </section>
  );
}
