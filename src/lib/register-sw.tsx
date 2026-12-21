// Registers the service worker (src/sw.ts). A new version waits until it's accepted, so a deploy
// never swaps the app's files out from under an open page; the toast offers to reload into it.
import { registerSW } from "virtual:pwa-register";
import { toast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";

export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const update = registerSW({
    onNeedRefresh() {
      toast({
        title: "A new version of Journee is ready.",
        duration: Infinity,
        action: (
          <ToastAction altText="Reload to update" onClick={accept}>
            Reload
          </ToastAction>
        ),
      });
    },
  });
  // The plugin reloads only for a version found when the page registered. One the browser finds
  // later, while the app stays open, takes over without a reload; so reload here once it has.
  function accept() {
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!reloading) {
        reloading = true;
        window.location.reload();
      }
    });
    update(true);
  }
}
