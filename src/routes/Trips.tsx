import { useUser } from "@clerk/react";
import { useEffect, useState } from "react";
import { createTrip, getTrips, insertUser, uploadBackground } from "@/api";
import { resizeImage } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { OfflinePhotosStatus } from "@/components/OfflineNotice";
import { cachedTrips, cacheTrips, saveTripsForOffline } from "@/lib/cache";
import { useOnline } from "@/hooks/use-online";
import BlurFade from "@/components/ui/blur-fade";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import TripCard from "@/components/TripCard";
import FloatingActionButton from "@/components/FloatingActionButton";
import AddTripDialog, { NewTrip } from "@/components/AddTripDialog";

type Trip = { trip_name: string; image_url: string; start_date: string; end_date: string; pending?: boolean };

export default function Trips() {
    const { toast } = useToast();
    const { user } = useUser(); // Destructure user object from useUser to access user details
    const username = user?.username;
    const { userId } = useSession();
    const online = useOnline();
    const [trips, setTrips] = useState<Trip[]>([]);
    const [dialogOpen, setDialogOpen] = useState(false);
    // Until the first fetch settles, "no trips" is unknown, not empty.
    const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
    const [attempt, setAttempt] = useState(0);

    // The copy on this device shows at once; the server's replaces it when it arrives.
    useEffect(() => {
        if (!userId) return;
        let shown = false;
        cachedTrips(userId).then((t) => {
            if (t && !shown) {
                setTrips((cur) => (cur.length ? cur : (t as Trip[])));
                setStatus("ready");
            }
        });
        (async () => {
          try {
              if (username) insertUser({ username }).catch((error) => console.error("Error inserting user:", error));
              const fresh: Trip[] = (await getTrips()) ?? [];
              shown = true;
              setTrips(fresh);
              setStatus("ready");
              cacheTrips(userId, fresh);
              saveTripsForOffline(userId, fresh);
          } catch (error) {
            console.error("Error fetching trips:", error);
            setStatus((s) => (s === "ready" ? s : "error"));
          }
        })();
      }, [userId, username, attempt, online]);

    // Optimistic: card appears immediately while the cover upload + insert run in the background.
    async function addTrip({ trip_name, date_range, file }: NewTrip) {
      const preview = file ? URL.createObjectURL(file) : "";
      setTrips((t) => [
        { trip_name, image_url: preview, start_date: date_range.from.toISOString(), end_date: date_range.to.toISOString(), pending: true },
        ...t,
      ]);
      try {
        const image_url = file ? await uploadBackground(await resizeImage(file), "backgrounds") : undefined;
        const result = await createTrip({ trip_name, daterange: date_range, image_url });
        if (result?.message) throw new Error(result.message);
        const fresh: Trip[] = await getTrips();
        setTrips(fresh);
        if (userId) cacheTrips(userId, fresh);
        return true;
      } catch (error) {
        console.error("Failed to create trip:", error);
        setTrips((t) => t.filter((x) => !(x.pending && x.trip_name === trip_name)));
        toast({
          variant: "destructive",
          title: `Couldn't save "${trip_name}".`,
          action: <ToastAction altText="Retry" onClick={() => setDialogOpen(true)}>Retry</ToastAction>,
        });
        return false;
      } finally {
        if (preview) URL.revokeObjectURL(preview);
      }
    }

    return (

    <div className="h-full w-full">
        {status === "loading" && trips.length === 0 && (
          <BlurFade delay={0.15} className="h-full">
            <LoadingState />
          </BlurFade>
        )}
        {status === "error" && trips.length === 0 && (
          <EmptyState
            title={online ? "Couldn't load your trips." : "You're offline, and no trips are saved on this device yet."}
            actionText="Try again"
            onAction={() => {
              setStatus("loading");
              setAttempt((n) => n + 1);
            }}
          />
        )}
        <EmptyState
          title="No trips recorded yet."
          actionText={online ? "Add Trip" : undefined}
          onAction={() => setDialogOpen(true)}
          className={status !== "ready" || trips.length !== 0 ? "hidden" : ""}
        />
        <BlurFade delay={0.25} inView className={`${trips.length!==0?"":"hidden"} h-full`}>
            <div className="flex h-full flex-wrap content-start justify-center">
              <OfflinePhotosStatus />
              {trips.map((trip) => (
                <TripCard
                  key={trip.trip_name}
                  trip={trip}
                  pending={trip.pending}
                  href={`/dates?${new URLSearchParams({
                    name: trip.trip_name,
                    start: trip.start_date,
                    end: trip.end_date,
                  })}`}
                />
              ))}
              <div className="h-[70px] w-full shrink-0 sm:hidden" />
            </div>
        </BlurFade>
        <FloatingActionButton onClick={() => setDialogOpen(true)} visible={trips.length !== 0 && online}>
          +
        </FloatingActionButton>
        <AddTripDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          existingNames={trips.map((t) => t.trip_name)}
          onSubmit={addTrip}
        />
    </div>
    )
}
