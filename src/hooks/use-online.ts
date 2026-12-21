import { useSyncExternalStore } from "react";

// Whether the device reports a network connection. "Online" can still mean no working internet,
// so online-only actions keep their own error handling.
const subscribe = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine);
