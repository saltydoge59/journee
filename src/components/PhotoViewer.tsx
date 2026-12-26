"use client"

import { useEffect, useCallback, useState } from "react";
import { IconX, IconChevronLeft, IconChevronRight, IconTrash } from "@tabler/icons-react";
import { AnimatePresence, motion } from "framer-motion";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface PhotoViewerProps {
  photos: string[];
  index: number | null;
  onClose: () => void;
  onNavigate: (index: number) => void;
  /** When given, shows a delete button (with a confirm step). */
  onDelete?: (photo: string) => void;
}

export default function PhotoViewer({ photos, index, onClose, onNavigate, onDelete }: PhotoViewerProps) {
  const open = index !== null;
  // The photo being confirmed, so the answer applies to it even if the list changes meanwhile.
  const [confirming, setConfirming] = useState<string | null>(null);
  const confirmOpen = confirming !== null;

  const goPrev = useCallback(() => {
    if (index === null) return;
    onNavigate((index - 1 + photos.length) % photos.length);
  }, [index, photos.length, onNavigate]);

  const goNext = useCallback(() => {
    if (index === null) return;
    onNavigate((index + 1) % photos.length);
  }, [index, photos.length, onNavigate]);

  useEffect(() => {
    if (!open || confirmOpen) return; // the confirm dialog owns the keyboard while it is up
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") goPrev();
      if (e.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, confirmOpen, onClose, goPrev, goNext]);

  return (
    <>
    <AnimatePresence>
      {open && index !== null && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={onClose}
        >
          {onDelete && (
            <button
              aria-label="Delete photo"
              onClick={(e) => { e.stopPropagation(); setConfirming(photos[index]); }}
              className="absolute right-16 top-4 rounded-sm bg-white/10 p-2 text-white/80 hover:bg-white/20 hover:text-white"
            >
              <IconTrash className="h-5 w-5" />
            </button>
          )}
          <button
            aria-label="Close"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-sm bg-white/10 p-2 text-white/80 hover:bg-white/20 hover:text-white"
          >
            <IconX className="h-5 w-5" />
          </button>

          {photos.length > 1 && (
            <button
              aria-label="Previous photo"
              onClick={(e) => { e.stopPropagation(); goPrev(); }}
              className="absolute left-2 sm:left-4 rounded-sm bg-white/10 p-2 text-white/80 hover:bg-white/20 hover:text-white"
            >
              <IconChevronLeft className="h-6 w-6" />
            </button>
          )}

          <motion.img
            key={photos[index]} // a new element per photo: a reused one shows the old photo until the next loads
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            src={photos[index]}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-[90vw] border border-white/10 object-contain shadow-2xl"
          />

          {photos.length > 1 && (
            <button
              aria-label="Next photo"
              onClick={(e) => { e.stopPropagation(); goNext(); }}
              className="absolute right-2 sm:right-4 rounded-sm bg-white/10 p-2 text-white/80 hover:bg-white/20 hover:text-white"
            >
              <IconChevronRight className="h-6 w-6" />
            </button>
          )}

          {photos.length > 1 && (
            <p className="font-mono-label absolute bottom-4 text-xs uppercase text-white/60">
              {index + 1} / {photos.length}
            </p>
          )}
        </motion.div>
      )}
    </AnimatePresence>
    {/* Outside the overlay so clicks in the dialog don't bubble up and close the viewer. */}
    <Dialog open={confirmOpen} onOpenChange={(o) => !o && setConfirming(null)}>
      <DialogContent className="w-[85vw] max-w-sm rounded-sm">
        <DialogHeader>
          <DialogTitle className="font-serif-display italic">Delete this photo?</DialogTitle>
          <DialogDescription>It will also disappear from the map. This can't be undone.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-3">
          <Button variant="outline" className="font-mono-label w-full rounded-sm text-xs uppercase" onClick={() => setConfirming(null)}>Cancel</Button>
          <Button
            className="font-mono-label w-full rounded-sm bg-[hsl(var(--seal))] text-xs uppercase text-[hsl(var(--seal-foreground))]"
            onClick={() => { setConfirming(null); if (confirming) onDelete?.(confirming); }}
          >
            Delete
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
