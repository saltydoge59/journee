// Thin fetch wrappers calling the server API routes. userId is derived server-side
// from the Clerk session, never sent from the client.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function json(res: Response): Promise<any> {
  if (!res.ok) {
    // Error pages from Cloudflare's edge (e.g. 413) are HTML; show the status instead.
    const text = (await res.text()).trim();
    throw new Error(text && !text.startsWith("<") ? text : `HTTP ${res.status}`);
  }
  return res.json();
}

export const insertUser = async ({ username }: { username: string }) => {
  const res = await fetch("/api/users", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
  return json(res);
};

export const createTrip = async ({
  trip_name,
  daterange,
  image_url,
}: {
  trip_name: string;
  daterange: { from: Date; to: Date };
  image_url?: string;
}) => {
  const res = await fetch("/api/trips", {
    method: "POST",
    body: JSON.stringify({ trip_name, daterange, image_url }),
  });
  if (res.status === 409) return { message: "Trip Name already taken." };
  return json(res);
};

export const getTrips = async () => {
  const res = await fetch("/api/trips");
  return json(res);
};

export const updateTrip = async ({ trip_name, imageURL }: { trip_name: string; imageURL: string }) => {
  const res = await fetch("/api/trips", {
    method: "PATCH",
    body: JSON.stringify({ trip_name, imageURL }),
  });
  return json(res);
};

export const updateTripDates = async ({
  trip_name,
  daterange,
}: {
  trip_name: string;
  daterange: { from: Date; to: Date };
}) => {
  const res = await fetch("/api/trips/dates", {
    method: "PATCH",
    body: JSON.stringify({ trip_name, daterange }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string; start_date: string; end_date: string };
  if (!res.ok) throw new Error(body.error || "Failed to update dates.");
  return body;
};

export const deleteTrip = async ({ trip_name }: { trip_name: string }) => {
  const res = await fetch("/api/trips", {
    method: "DELETE",
    body: JSON.stringify({ trip_name }),
  });
  return json(res);
};

export const getLog = async ({ day, trip_name }: { day: number; trip_name: string }) => {
  const params = new URLSearchParams({ trip_name, day: String(day) });
  const res = await fetch(`/api/logs?${params}`);
  return json(res);
};

export const getAllLogs = async ({ trip_name }: { trip_name: string }) => {
  const params = new URLSearchParams({ trip_name });
  const res = await fetch(`/api/logs?${params}`);
  return json(res);
};

export const editLog = async ({
  trip_name,
  day,
  entry,
  title,
  loc,
}: {
  trip_name: string;
  day: number;
  entry: string;
  title: string;
  loc: string;
}) => {
  const res = await fetch("/api/logs", {
    method: "PATCH",
    body: JSON.stringify({ trip_name, day, entry, title, loc }),
  });
  return json(res);
};

export const getPhotos = async ({
  trip_name,
  start_day,
  end_day,
}: {
  trip_name: string;
  start_day: number;
  end_day: number;
}) => {
  const params = new URLSearchParams({
    trip_name,
    start_day: String(start_day),
    end_day: String(end_day),
  });
  const res = await fetch(`/api/photos?${params}`);
  return json(res);
};

export const insertPhotos = async ({
  trip_name,
  day,
  imageURL,
  taken_at,
}: {
  trip_name: string;
  day: number;
  imageURL: string;
  taken_at: string | null;
}) => {
  const res = await fetch("/api/photos", {
    method: "POST",
    body: JSON.stringify({ trip_name, day, imageURL, taken_at }),
  });
  return json(res);
};

export const deletePhotos = async ({
  trip_name,
  day,
  imageURL,
}: {
  trip_name: string;
  day: number;
  imageURL: string;
}) => {
  const res = await fetch("/api/photos", {
    method: "DELETE",
    body: JSON.stringify({ trip_name, day, imageURL }),
  });
  return json(res);
};


export const uploadBackground = async (file: File, bucketName: string) => {
  const form = new FormData();
  form.append("file", file);
  form.append("bucketName", bucketName);
  const res = await fetch("/api/upload", { method: "POST", body: form });
  const { imageURL } = await json(res);
  return imageURL as string;
};

export const uploadPhotos = async (
  day: number,
  trip_name: string,
  file: File,
  bucketName: string
) => {
  const form = new FormData();
  form.append("file", file);
  form.append("bucketName", bucketName);
  form.append("trip_name", trip_name);
  form.append("day", String(day));
  const res = await fetch("/api/upload", { method: "POST", body: form });
  const { imageURL } = await json(res);
  return imageURL as string;
};

// Streams the SSE body of an answer. No id = start a new chat (its id is the first event).
export const chat = async ({ id, message, signal }: { id?: string; message: string; signal?: AbortSignal }) => {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, message }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(await res.text());
  return res.body;
};

export const listChats = async (): Promise<{ id: string; title: string; updated_at: string }[]> =>
  json(await fetch("/api/chat"));

export const getChat = async (id: string) => json(await fetch(`/api/chat/${encodeURIComponent(id)}`));

export const deleteChat = async (id: string) => {
  const res = await fetch(`/api/chat/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(await res.text());
};
