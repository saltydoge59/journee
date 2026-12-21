import { Hono } from "hono";
import { getAuth } from "@clerk/hono";
import type { CloudflareBindings } from "../env";

const photos = new Hono<{ Bindings: CloudflareBindings }>();

// Oldest shot first; photos with no recorded time go last, in the order they were added.
const ORDER = "ORDER BY day, taken_at IS NULL, taken_at, rowid";

photos.get("/", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);

  const trip_name = c.req.query("trip_name");
  const start_day = Number(c.req.query("start_day"));
  const end_day = Number(c.req.query("end_day"));
  if (!trip_name) return c.text("trip_name is required", 400);

  const query =
    end_day !== -1
      ? c.env.DB.prepare(
          `SELECT day, imageURL, taken_at FROM photos WHERE user_id = ? AND trip_name = ? AND day >= ? AND day <= ? ${ORDER}`
        ).bind(userId, trip_name, start_day, end_day)
      : c.env.DB.prepare(
          `SELECT day, imageURL, taken_at FROM photos WHERE user_id = ? AND trip_name = ? AND day = ? ${ORDER}`
        ).bind(userId, trip_name, start_day);

  const { results } = await query.all();

  return c.json(results);
});

photos.post("/", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);

  const { trip_name, day, imageURL, taken_at } = await c.req.json<{
    trip_name: string;
    day: number;
    imageURL: string;
    taken_at?: string | null;
  }>();

  // A device that sends a photo again (its first answer was lost) mustn't add it twice.
  await c.env.DB.prepare(
    `INSERT INTO photos (user_id, day, trip_name, imageURL, taken_at)
     SELECT ?1, ?2, ?3, ?4, ?5
     WHERE NOT EXISTS (SELECT 1 FROM photos WHERE user_id = ?1 AND day = ?2 AND trip_name = ?3 AND imageURL = ?4)`
  )
    .bind(userId, day, trip_name, imageURL, taken_at ?? null)
    .run();

  return c.json({ ok: true });
});

photos.delete("/", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);

  const { trip_name, day, imageURL } = await c.req.json<{
    trip_name: string;
    day: number;
    imageURL: string;
  }>();

  await c.env.DB.prepare(
    "DELETE FROM photos WHERE user_id = ? AND trip_name = ? AND day = ? AND imageURL = ?"
  )
    .bind(userId, trip_name, day, imageURL)
    .run();

  return c.json({ ok: true });
});

export default photos;
