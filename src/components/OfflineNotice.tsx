import { useEffect, useState } from "react";
import { useOnline } from "@/hooks/use-online";

// A line under the navbar while offline, so it's clear why some things are missing.
export function OfflineBanner() {
  if (useOnline()) return null;
  return (
    <p role="status" className="font-mono-label border-b border-border bg-secondary px-5 py-1.5 text-center text-[11px] uppercase text-muted-foreground">
      Offline · your writing and photos are saved on this device and sent when you're back online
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
