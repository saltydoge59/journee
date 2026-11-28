import { Hono } from "hono";
import { getAuth } from "@clerk/hono";
import type { CloudflareBindings } from "../env";

const MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct"; // 131k context

type Msg = { role: "user" | "assistant"; content: string };
type LogRow = { trip: string; date: string; day: number; title: string | null; location: string | null; entry: string | null };

const chat = new Hono<{ Bindings: CloudflareBindings }>();

chat.post("/", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);

  const body = await c.req.json<{ messages?: unknown }>().catch(() => null);
  const messages = Array.isArray(body?.messages)
    ? (body.messages as Msg[])
        .filter(
          (m) =>
            (m?.role === "user" || m?.role === "assistant") &&
            typeof m.content === "string" &&
            m.content.length <= 4000
        )
        .slice(-10)
    : [];
  if (messages.at(-1)?.role !== "user") return c.text("messages must end with a user message", 400);

  // ponytail: whole log history goes into the prompt (heaviest user ~22k tokens).
  // Ceiling is the model's 131k context; past that, prefilter with SQL LIKE, then Vectorize RAG.
  const { results } = await c.env.DB.prepare(
    `SELECT trip, date, day, title, location, entry FROM logs
     WHERE user_id = ? AND (entry IS NOT NULL OR title IS NOT NULL OR location IS NOT NULL)
     ORDER BY date, trip, day`
  )
    .bind(userId)
    .all<LogRow>();

  const logText = results
    .map((r, i) => {
      const text = (r.entry ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
      return `#${i} [${r.trip} | ${r.date.slice(0, 10)} | Day ${r.day} | ${r.title ?? ""} | ${r.location ?? ""}] ${text}`;
    })
    .join("\n");

  const system = `You are Journee, a helpful assistant answering questions about the user's own travel journal.
Answer ONLY from the journal entries below. When you mention a visit, cite the trip name and date (e.g. "Japan Dec 2024, 15 Apr 2025").
If a place appears on several days, list every date. Answer in friendly, natural sentences, not bare lists of dates.
If the entries don't contain the answer, say you couldn't find it in their logs. Be concise.
End your answer with one final line "SOURCES: <ids>" listing the # ids of the entries you used, e.g. "SOURCES: 3, 4". Write "SOURCES: none" if you used none.
Each line is: #id [trip | date | day number | title | location] entry text.

JOURNAL:
${logText || "(no entries yet)"}`;

  const stream = await c.env.AI.run(MODEL, {
    messages: [{ role: "system", content: system }, ...messages],
    stream: true,
    max_tokens: 1024,
  });

  // ponytail: ships metadata for every row (no entry text) so the client can map SOURCES ids to day cards.
  // Fine at ~100 rows; parse SOURCES server-side if users get much bigger.
  const sources = results.map(({ trip, day, date, title, location }) => ({ trip, day, date, title, location }));
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  writer.write(new TextEncoder().encode(`data: ${JSON.stringify({ sources })}\n\n`)).then(() => {
    writer.releaseLock();
    return (stream as ReadableStream).pipeTo(writable);
  }).catch(() => {}); // client navigated away mid-stream

  return new Response(readable, { headers: { "content-type": "text/event-stream" } });
});

export default chat;
