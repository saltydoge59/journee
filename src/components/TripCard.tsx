import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

interface TripCardProps {
  trip: {
    trip_name: string;
    image_url: string;
    start_date: string;
    end_date: string;
  };
  href: string;
  pending?: boolean; // still saving: not clickable yet
  className?: string;
}

export default function TripCard({ trip, href, pending = false, className = "" }: TripCardProps) {
  const outer = cn("mx-auto w-11/12 sm:w-5/6 mt-3 h-1/2 block", pending && "opacity-60", className);
  const card = (
      <div
        style={trip.image_url ? {backgroundImage:`url(${trip.image_url})`} : undefined}
        className={cn("group relative flex h-full w-full flex-col justify-end overflow-hidden rounded-sm border border-border bg-muted bg-cover shadow-md", !pending && "cursor-pointer")}
      >
        {pending && (
          <span className="font-mono-label absolute right-3 top-3 z-10 animate-pulse rounded-sm bg-black/50 px-2 py-1 text-[10px] uppercase text-white">
            Saving…
          </span>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <div className="relative z-10 flex h-full items-end p-5">
          <h1 className="font-serif-display text-3xl italic text-white drop-shadow-md">
            {trip.trip_name}
          </h1>
        </div>
      </div>
  );
  return pending ? (
    <div aria-busy className={outer}>{card}</div>
  ) : (
    <Link to={href} className={outer}>{card}</Link>
  );
}