import { useRef } from "react";
import { IconPlus } from "@tabler/icons-react";
import ClipLoader from "react-spinners/ClipLoader";

export type PendingPhoto = { id: string; preview: string };

// Apple Photos-style library grid: square crops, hairline gaps, every photo shown.
export default function PhotoGrid({ photos, pending, onOpen, onAdd }: {
  photos: string[];
  pending: PendingPhoto[];
  onOpen: (index: number) => void;
  onAdd: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const count = photos.length + pending.length;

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
              <img src={src} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 hover:scale-105" />
            </button>
          ))}
          {pending.map((p) => (
            <div key={p.id} className="relative aspect-square bg-secondary">
              <img src={p.preview} alt="" className="h-full w-full object-cover opacity-40" />
              <span className="absolute inset-0 flex items-center justify-center">
                <ClipLoader color="hsl(var(--foreground))" size={18} aria-label="Uploading" />
              </span>
            </div>
          ))}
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
