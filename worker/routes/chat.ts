import { Hono } from "hono";
import { getAuth } from "@clerk/hono";
import type { CloudflareBindings } from "../env";

const MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct"; // 131k context

type Source = { trip: string; day: number; date: string; title: string | null; location: string | null };
type Msg = { role: "user" | "assistant"; content: string; sources?: Source[] };
type LogRow = Source & { entry: string | null };


// Pre-format dates so the model copies them; it miscounts days when converting ISO dates itself.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

// Cards = log days whose date appears in the answer. Same date in several trips: keep the trips the answer names.
// ponytail: plain string match; relies on the model copying fmtDate's format, which the prompt asks for.
export const citedDays = (answer: string, rows: Source[]): Source[] => {
  const hits = rows.filter((r) => answer.includes(fmtDate(r.date)));
  return hits
    .filter((r) => answer.includes(r.trip.trim()) || hits.filter((h) => h.date === r.date).length === 1)
    .slice(0, 6);
};

const chat = new Hono<{ Bindings: CloudflareBindings }>();

chat.get("/", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);
  const { results } = await c.env.DB.prepare(
    "SELECT id, title, updated_at FROM chats WHERE user_id = ? ORDER BY updated_at DESC"
  )
    .bind(userId)
    .all();
  return c.json(results);
});

chat.get("/:id", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);
  const row = await c.env.DB.prepare("SELECT id, title, messages FROM chats WHERE id = ? AND user_id = ?")
    .bind(c.req.param("id"), userId)
    .first<{ id: string; title: string; messages: string }>();
  if (!row) return c.text("Not found", 404);
  return c.json({ ...row, messages: JSON.parse(row.messages) });
});

chat.delete("/:id", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);
  await c.env.DB.prepare("DELETE FROM chats WHERE id = ? AND user_id = ?").bind(c.req.param("id"), userId).run();
  return c.body(null, 204);
});

// Body: { id?: string, message: string }. No id = start a new chat.
// Streams SSE events: {id} first, then {response: token}…, then {sources} (day cards), then {title} for new chats.
chat.post("/", async (c) => {
  const { userId } = getAuth(c) ?? {};
  if (!userId) return c.text("Unauthorized", 401);

  const body = await c.req.json<{ id?: unknown; message?: unknown }>().catch(() => null);
  const question = typeof body?.message === "string" ? body.message.trim() : "";
  if (!question || question.length > 4000) return c.text("message is required (max 4000 chars)", 400);

  let history: Msg[] = [];
  let id = typeof body?.id === "string" ? body.id : "";
  const isNew = !id;
  if (isNew) {
    id = crypto.randomUUID();
  } else {
    const row = await c.env.DB.prepare("SELECT messages FROM chats WHERE id = ? AND user_id = ?")
      .bind(id, userId)
      .first<{ messages: string }>();
    if (!row) return c.text("Not found", 404);
    history = JSON.parse(row.messages);
  }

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
    .map((r) => {
      const text = (r.entry ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
      return `[${r.trip} | ${fmtDate(r.date)} | Day ${r.day} | ${r.title ?? ""} | ${r.location ?? ""}] ${text}`;
    })
    .join("\n");

  const system = `You are Journee, a helpful assistant answering questions about the user's own travel journal.
Answer ONLY from the journal entries below. When you mention a visit, cite the trip name and date.
Copy dates exactly as written in the journal (e.g. "3 Apr 2025").
If a place appears on several days, list every date. Answer in friendly, natural sentences, not bare lists of dates.
If the entries don't contain the answer, say you couldn't find it in their logs. Be concise.
Each line is: [trip | date | day number | title | location] entry text.

JOURNAL:
${logText || "(no entries yet)"}`;

  const modelMessages = [...history, { role: "user" as const, content: question }]
    .slice(-10)
    .map(({ role, content }) => ({ role, content }));

  const aiStream = (await c.env.AI.run(MODEL, {
    messages: [{ role: "system", content: system }, ...modelMessages],
    stream: true,
    max_tokens: 1024,
  })) as ReadableStream;

  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const enc = new TextEncoder();
  // Writes fail once the client disconnects; keep going so the answer is still saved.
  const send = (data: object) => writer.write(enc.encode(`data: ${JSON.stringify(data)}\n\n`)).catch(() => {});

  const work = (async () => {
    await send({ id });

    let answer = "";
    let buf = "";
    const reader = aiStream.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
        const token: string = JSON.parse(line.slice(6)).response ?? "";
        answer += token;
        await send({ response: token });
      }
    }

    const sources = citedDays(answer, results).map(({ trip, day, date, title, location }) => ({
      trip,
      day,
      date,
      title,
      location,
    }));
    await send({ sources });

    const messages: Msg[] = [
      ...history,
      { role: "user", content: question },
      { role: "assistant", content: answer.trim(), sources },
    ];
    const now = new Date().toISOString();

    if (!isNew) {
      await c.env.DB.prepare("UPDATE chats SET messages = ?, updated_at = ? WHERE id = ? AND user_id = ?")
        .bind(JSON.stringify(messages), now, id, userId)
        .run();
      return;
    }

    // Save with the question as title first, so the chat exists even if titling fails.
    await c.env.DB.prepare(
      "INSERT INTO chats (id, user_id, title, messages, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
      .bind(id, userId, question.slice(0, 60), JSON.stringify(messages), now, now)
      .run();

    const titled = (await c.env.AI.run(MODEL, {
      messages: [
        {
          role: "system",
          content: "Write a short, natural 2-5 word title for this chat, like \"Kyoto visits\" or \"Food in Iceland\". Reply with the title only: no quotes, no punctuation at the end.",
        },
        { role: "user", content: `Question: ${question}\nAnswer: ${messages[messages.length - 1].content}` },
      ],
      max_tokens: 20,
    }).catch(() => null)) as { response?: string } | null;
    const title = titled?.response?.trim().replace(/^["']|["'.]$/g, "").slice(0, 60);
    if (title) {
      await c.env.DB.prepare("UPDATE chats SET title = ? WHERE id = ? AND user_id = ?").bind(title, id, userId).run();
      await send({ title });
    }
  })()
    .catch((e) => {
      console.error("chat stream failed", e);
      return send({ error: true });
    })
    .finally(() => writer.close().catch(() => {}));

  c.executionCtx.waitUntil(work);
  return new Response(readable, { headers: { "content-type": "text/event-stream" } });
});

export default chat;
