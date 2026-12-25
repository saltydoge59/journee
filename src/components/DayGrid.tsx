import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { IconMapPin } from "@tabler/icons-react";
import { useOnline } from "@/hooks/use-online";
import BlurFade from "@/components/ui/blur-fade";

interface DayGridProps {
  daysArray: Date[];
  tripName: string;
  logs: {entry: any, title: any, day: any, location: any}[];
  // The days missing from logs couldn't be loaded; until then they're still loading.
  failed: boolean;
  onReload: () => void;
}

export default function DayGrid({ daysArray, tripName, logs, failed, onReload }: DayGridProps) {
  const online = useOnline();
  const incomplete = daysArray.some((_, i) => !logs.some((l) => l.day === i + 1));
  return (
    <BlurFade inView delay={0.5}>
      <div className="mx-auto mt-8 max-w-3xl px-4 sm:px-6">
        {failed && incomplete && (
          <p role="status" className="mb-4 text-sm text-muted-foreground">
            {online ? "Couldn't load all of this trip's days." : "You're offline, and not all of this trip's days are saved on this device yet."}{" "}
            <button type="button" onClick={onReload} className="underline hover:text-foreground">Try again</button>
          </p>
        )}
        {!failed && incomplete && <p role="status" className="sr-only">Loading this trip's days…</p>}
        <div className="border-t border-border">
          {daysArray.map((day, index) => {
            // Match by day number, not array position: a day can have several log rows (left over from a deleted same-name trip).
            const log = logs.find((l) => l.day === index + 1 && l.entry != null) ?? logs.find((l) => l.day === index + 1);
            const hasEntry = log?.entry != null;
            return (
              <Link
                key={index}
                to={`/day?${new URLSearchParams({
                  day: day.toLocaleDateString("en-us"),
                  trip: tripName,
                  num: String(Number(index) + 1),
                })}`}
                className="group flex items-baseline gap-2.5 border-b border-border py-3 transition-colors hover:bg-secondary/60 sm:gap-4"
              >
                <span className="font-mono-label w-5 shrink-0 text-xs tabular-nums text-muted-foreground sm:w-10">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "h-2.5 w-2.5 shrink-0 rounded-full border",
                    hasEntry
                      ? "border-primary bg-primary"
                      : "border-muted-foreground/40 bg-transparent"
                  )}
                />
                <span className="font-mono-label shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                  {day.toLocaleDateString("en-us", { month: "short", day: "numeric" })}
                </span>
                {/* Phones: location stacks under the title so each gets the full row width. sm+: location sits on the right. */}
                <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-4">
                  <span
                    className={cn(
                      "truncate text-base",
                      hasEntry ? "text-foreground" : "italic text-muted-foreground/70"
                    )}
                  >
                    {hasEntry ? (log?.title || `Day ${index + 1}`) : log ? "Nothing recorded" : failed ? "Not loaded" : (
                      <span aria-hidden className="inline-block h-3.5 w-32 animate-pulse rounded-sm bg-muted-foreground/20 align-middle motion-reduce:animate-none" />
                    )}
                  </span>
                  {log?.location && (
                    <span className="flex min-w-0 items-center gap-1 font-mono-label text-xs text-muted-foreground sm:ml-auto sm:max-w-[40%] sm:shrink-0">
                      <IconMapPin aria-hidden className="h-3 w-3 shrink-0" />
                      <span className="truncate">{log.location}</span>
                    </span>
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </BlurFade>
  );
}