"use client"

import { useEffect, useCallback, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { IconX, IconChevronLeft, IconChevronRight, IconTrash } from "@tabler/icons-react";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import ClipLoader from "react-spinners/ClipLoader";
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

const LOCK_PX = 8; // movement before a swipe counts, and is held to one direction
const FLICK = 0.4; // px per ms: a quick swipe counts however short
const CLOSE_PX = 120; // how far up or down a slow swipe must go to close

type Swipe = {
  id: number;
  x: number;
  y: number;
  axis: "x" | "y" | null;
  from: number; // where the row of photos was when the swipe took hold
  trail: { x: number; y: number; t: number }[]; // the last 100ms, for speed
};

function Slide({ src, label }: { src: string; label: string }) {
  const [settled, setSettled] = useState(false); // loaded, or failed
  return (
    <>
      {!settled && <ClipLoader color="#fff" size={24} aria-label="Loading photo" className="absolute" />}
      <img
        src={src}
        alt={label}
        draggable={false}
        onLoad={() => setSettled(true)}
        onError={() => setSettled(true)}
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[85vh] max-w-[90vw] border border-white/10 object-contain text-white/60 shadow-2xl ${settled ? "" : "opacity-0"}`}
      />
    </>
  );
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

  // Photos sit side by side, one screen apart. x moves the row; y moves it up or down to close.
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const backdrop = useTransform(y, [-400, 0, 400], [0.2, 1, 0.2]);
  const reduceMotion = useReducedMotion();
  const glide = { type: "tween" as const, ease: "easeOut" as const, duration: reduceMotion ? 0 : 0.22 };
  const [width, setWidth] = useState(() => document.documentElement.clientWidth);
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    const measure = () => {
      setWidth(document.documentElement.clientWidth);
      setZoomed((vv?.scale ?? 1) > 1.01);
    };
    measure();
    window.addEventListener("resize", measure);
    vv?.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      vv?.removeEventListener("resize", measure);
    };
  }, []);

  // Slide to a neighbour; go straight there when opening, looping round, or if the list changed.
  const shown = useRef<{ index: number; count: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const last = shown.current;
    shown.current = index === null ? null : { index, count: photos.length, width };
    if (index === null) return;
    if (!last) y.jump(0);
    const to = -index * width;
    if (last && last.count === photos.length && last.width === width && Math.abs(last.index - index) === 1) animate(x, to, glide);
    else x.jump(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, photos.length, width]);

  const swipe = useRef<Swipe | null>(null);
  const swiped = useRef(false); // so the end of a swipe isn't also taken as a tap

  const settle = () => {
    if (index !== null) animate(x, -index * width, glide);
    animate(y, 0, glide);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.isPrimary) swiped.current = false;
    if (e.pointerType === "mouse") return;
    // A second finger is a pinch: leave it to the browser. So is moving around a zoomed photo.
    if (!e.isPrimary || zoomed) {
      if (swipe.current?.axis) settle();
      swipe.current = null;
      return;
    }
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null, from: 0, trail: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] };
  };

  const onPointerMove = (e: PointerEvent) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId || index === null) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    s.trail = [...s.trail.filter((p) => e.timeStamp - p.t < 100), { x: e.clientX, y: e.clientY, t: e.timeStamp }];
    if (!s.axis) {
      if (Math.hypot(dx, dy) < LOCK_PX) return;
      s.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      swiped.current = true;
      x.stop();
      y.stop();
      s.from = x.get();
    }
    if (s.axis === "y") y.set(dy);
    // Past the first or last photo it only gives a little.
    else x.set(s.from + (photos[index + (dx < 0 ? 1 : -1)] ? dx : dx * 0.3));
  };

  const onPointerUp = (e: PointerEvent) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    swipe.current = null;
    if (!s.axis || index === null) return;
    const moved = e[s.axis === "x" ? "clientX" : "clientY"] - s[s.axis];
    const first = s.trail.find((p) => e.timeStamp - p.t < 100);
    const speed = first ? (e[s.axis === "x" ? "clientX" : "clientY"] - first[s.axis]) / Math.max(e.timeStamp - first.t, 1) : 0;
    const flicked = Math.abs(speed) > FLICK && Math.sign(speed) === Math.sign(moved);
    // Pulled back before letting go: a change of mind.
    const pulledBack = Math.abs(speed) > FLICK && !flicked;
    if (s.axis === "y" && !pulledBack && (flicked || Math.abs(moved) > CLOSE_PX)) {
      animate(y, Math.sign(moved) * window.innerHeight, glide);
      onClose();
      return;
    }
    const next = index + (moved < 0 ? 1 : -1);
    if (s.axis === "x" && !pulledBack && (flicked || Math.abs(moved) > width / 4) && photos[next]) onNavigate(next);
    else settle();
  };

  const onPointerCancel = (e: PointerEvent) => {
    if (swipe.current?.id !== e.pointerId) return;
    if (swipe.current.axis) settle();
    swipe.current = null;
  };

  return (
    <>
    <AnimatePresence>
      {open && index !== null && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex select-none items-center justify-center overflow-hidden"
          // Swipes are handled here and pinching by the browser, which also pans once zoomed in.
          style={{ touchAction: zoomed ? "auto" : "pinch-zoom" }}
          onClick={() => { if (!swiped.current) onClose(); }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          <motion.div className="absolute inset-0 bg-black/90" style={{ opacity: backdrop }} />
          <motion.div className="absolute inset-0" style={{ x, y }}>
            {/* The photos either side are loaded too, ready to swipe to. */}
            {photos.map((src, i) => Math.abs(i - index) <= 1 && (
              <div
                key={src}
                aria-hidden={i !== index}
                className="absolute inset-y-0 flex w-full items-center justify-center"
                style={{ left: `${i * 100}%` }}
              >
                <Slide src={src} label={`Photo ${i + 1}`} />
              </div>
            ))}
          </motion.div>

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
