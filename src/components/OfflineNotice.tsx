import { useEffect, useState, useSyncExternalStore } from "react";
import { useOnline } from "@/hooks/use-online";
import { offlinePhotos, onOfflinePhotos } from "@/lib/cache";

// A line under the navbar while offline, so it's clear why some things are missing.
export function OfflineBanner() {
  if (useOnline()) return null;
  return (
    <p role="status" className="font-mono-label border-b border-border bg-secondary px-5 py-1.5 text-center text-[11px] uppercase text-muted-foreground">
      Offline · your writing and photos are saved on this device and sent when you're back online
    </p>
  );
}

// How many of the user's photos are on this device, for reading offline (src/lib/cache.ts).
export function OfflinePhotosStatus() {
  const p = useSyncExternalStore(onOfflinePhotos, offlinePhotos);
  const online = useOnline();
  if (!p || p.total === 0) return null;
  const count = `${p.kept} of ${p.total} photos`;
  const text =
    p.state === "done"
      ? `All ${p.total} photos saved for offline`
      : p.state === "full"
        ? `${count} saved for offline · this device has no room for more`
        : !online
          ? `${count} saved for offline · the rest download when you're back online`
          : p.state === "saving"
            ? `Saving photos for offline · ${count}`
            : `${count} saved for offline · trying again shortly`;
  return (
    <p role="status" className="font-mono-label w-full px-5 pt-4 text-center text-[11px] uppercase text-muted-foreground">
      {text}
    </p>
  );
}

const HINT_KEY = "journee:homeScreenHintSeen";

// Safari may delete a website's stored data after about a week without a visit; an app added to
// the Home Screen keeps it. So on an iPhone or iPad in a Safari tab, say so once.
export function HomeScreenHint() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const installed = (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
    if (ios && !installed && !localStorage.getItem(HINT_KEY)) setShow(true);
  }, []);
  if (!show) return null;
  const dismiss = () => {
    localStorage.setItem(HINT_KEY, "1");
    setShow(false);
  };
  return (
    <div role="note" className="flex items-start gap-3 border-b border-border bg-secondary px-5 py-2 text-sm text-muted-foreground">
      <p className="flex-1">
        To keep your journal available offline, add Journee to your Home Screen: tap Share, then Add to Home Screen. In a
        Safari tab, saved trips may be cleared after a week without a visit.
      </p>
      <button type="button" onClick={dismiss} className="font-mono-label shrink-0 text-xs uppercase text-foreground">
        Got it
      </button>
    </div>
  );
}
