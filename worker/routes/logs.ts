import { Hono } from "hono";
import { getAuth } from "@clerk/hono";
import type { CloudflareBindings } from "../env";

const logs = new Hono<{ Bindings: CloudflareBindings }>();

logs.get("/", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);

  const trip_name = c.req.query("trip_name");
  const day = c.req.query("day");
  if (!trip_name) return c.text("trip_name is required", 400);

  if (day !== undefined) {
    const log = await c.env.DB.prepare(
      "SELECT entry, title, location, edited_at FROM logs WHERE user_id = ? AND trip = ? AND day = ?"
    )
      .bind(userId, trip_name, Number(day))
      .first();
    return c.json(log ?? null);
  }

  const { results } = await c.env.DB.prepare(
    "SELECT entry, title, day, location, edited_at FROM logs WHERE user_id = ? AND trip = ? ORDER BY day ASC"
  )
    .bind(userId, trip_name)
    .all();

  return c.json(results);
});

// ISO 8601 UTC as Date.toISOString() writes it, so stored values compare correctly as strings.
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

// A save carries edited_at, when it was made on the device. It's applied only if it's at
// least as new as the stored entry, so a save that waited offline can't overwrite text saved
// since. Not applied: "stale" (newer text is stored) or "missing" (no such day, e.g. the
// trip's dates changed). Clients that send no edited_at count as editing now.
logs.patch("/", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);

  const { trip_name, day, entry, title, loc, edited_at } = await c.req.json<{
    trip_name: string;
    day: number;
    entry: string;
    title: string;
    loc: string;
    edited_at?: string;
  }>();
  if (edited_at !== undefined && !ISO.test(edited_at)) return c.text("edited_at must be an ISO 8601 UTC time", 400);

  // A device clock running fast would otherwise block every later save from a correct one.
  const now = new Date().toISOString();
  const at = edited_at === undefined || edited_at > now ? now : edited_at;

  const { meta } = await c.env.DB.prepare(
    "UPDATE logs SET entry = ?, title = ?, location = ?, edited_at = ? WHERE user_id = ? AND day = ? AND trip = ? AND (edited_at IS NULL OR edited_at <= ?)"
  )
    .bind(entry, title, loc, at, userId, day, trip_name, at)
    .run();
  if (meta.changes > 0) return c.json({ ok: true, applied: true });

  const exists = await c.env.DB.prepare("SELECT 1 FROM logs WHERE user_id = ? AND day = ? AND trip = ?")
    .bind(userId, day, trip_name)
    .first();
  return c.json({ ok: true, applied: false, reason: exists ? "stale" : "missing" });
});

export default logs;
