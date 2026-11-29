import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { IconMapPin } from "@tabler/icons-react";
import BlurFade from "@/components/ui/blur-fade";

interface DayGridProps {
  daysArray: Date[];
  tripName: string;
  logs: {entry: any, title: any, day: any, location: any}[];
}

export default function DayGrid({ daysArray, tripName, logs }: DayGridProps) {
  return (
    <BlurFade inView delay={0.5}>
      <div className="mx-auto mt-8 max-w-3xl px-4 sm:px-6">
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
                    {hasEntry ? (log?.title || `Day ${index + 1}`) : "Nothing recorded"}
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