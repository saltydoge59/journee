import { Hono } from "hono";
import { getAuth } from "@clerk/hono";
import type { CloudflareBindings } from "../env";

const upload = new Hono<{ Bindings: CloudflareBindings }>();

// Mirrors the old Supabase Storage path shapes so existing R2 keys keep working:
// backgrounds/<userId>/<ts>_<filename>  and  photos/<userId>/<trip>/<day>/<ts>_<filename>
upload.post("/", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);

  const form = await c.req.formData();
  const file = form.get("file") as File | null;
  const bucketName = form.get("bucketName") as string | null; // "backgrounds" | "photos"
  const trip_name = form.get("trip_name") as string | null;
  const day = form.get("day") as string | null;
  // Chosen by the device for a photo it may have to send again (after an upload whose answer was
  // lost): the same id gives the same key, so a repeat replaces the object instead of adding one.
  const upload_id = form.get("upload_id") as string | null;
  if (upload_id !== null && !/^[0-9a-f-]{36}$/.test(upload_id)) return c.text("upload_id must be a UUID", 400);

  if (!file || !bucketName) {
    return c.text("file and bucketName are required", 400);
  }

  const key =
    bucketName === "photos"
      ? `photos/${userId}/${trip_name}/${day}/${upload_id ?? Date.now()}_${file.name}`
      : `backgrounds/${userId}/${Date.now()}_${file.name}`;

  await c.env.MEDIA.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type },
  });

  return c.json({ imageURL: `${c.env.MEDIA_PUBLIC_BASE}/${key}` });
});

export default upload;
