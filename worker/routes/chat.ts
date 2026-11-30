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
// (^|\D) so "1 Apr 2025" doesn't match inside "11 Apr 2025".
export const citedDays = (answer: string, rows: Source[]): Source[] => {
  // The model sometimes ignores the format and writes "July 28, 2025" / "Jul 28, 2025", so accept those too.
  const hits = rows.filter((r) => {
    const [d, mon, y] = fmtDate(r.date).split(" ");
    return new RegExp(`(^|\\D)(${d} ${mon}\\w* ${y}|${mon}\\w* ${d}, ${y})`).test(answer);
  });
  return hits
    .filter((r) => answer.includes(r.trip.trim()) || hits.filter((h) => fmtDate(h.date) === fmtDate(r.date)).length === 1)
    .slice(0, 6);
};

// What the question is about, picked by a small first model call. Empty = whole journal.
export type Scope = { place?: unknown; locations?: unknown; trips?: unknown; from?: unknown; to?: unknown };

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const day = (v: unknown) => (typeof v === "string" ? Date.parse(v.slice(0, 10)) : NaN);

// Place/trip match OR'd together, then AND'd with the date range. Nothing left = fall back to every row.
export const applyScope = <R extends LogRow>(rows: R[], s: Scope): R[] => {
  const locs = strings(s.locations).map((l) => l.toLowerCase().trim());
  // Entry text is searched for the place name itself, not the picked locations: those can hold
  // several places ("Perpignan, France & Tarragonan Spain").
  const place = typeof s.place === "string" ? s.place.toLowerCase().trim() : "";
  const trips = new Set(strings(s.trips).map((t) => t.trim()));
  const from = day(s.from);
  const to = day(s.to) + 86_400_000 - 1; // inclusive end of day
  let out = rows;
  if (locs.length || trips.size || place.length > 2) {
    out = out.filter((r) => {
      const hay = `${r.title ?? ""} ${r.entry ?? ""}`.toLowerCase();
      return (
        trips.has(r.trip.trim()) ||
        locs.includes((r.location ?? "").toLowerCase().trim()) ||
        (place.length > 2 && hay.includes(place))
      );
    });
  }
  if (!isNaN(from)) out = out.filter((r) => Date.parse(r.date) >= from);
  if (!isNaN(to)) out = out.filter((r) => Date.parse(r.date) <= to);
  return out.length ? out : rows;
};

// The small model sometimes invents a place or trip the user never mentioned. Keep only ones
// that appear in the conversation; an invented place takes its picked locations with it.
export const grounded = (s: Scope, convo: string): Scope => {
  const said = convo.toLowerCase();
  const place = typeof s.place === "string" && said.includes(s.place.toLowerCase().trim()) ? s.place : undefined;
  return {
    ...s,
    place,
    locations: typeof s.place === "string" && !place ? [] : s.locations,
    trips: strings(s.trips).filter((t) => said.includes(t.toLowerCase().trim())),
  };
};

const parseScope = (raw: unknown): Scope => {
  if (raw && typeof raw === "object") return raw as Scope; // some models return parsed JSON
  if (typeof raw !== "string") return {};
  try {
    return JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
  } catch {
    return {};
  }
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
  const { results: all } = await c.env.DB.prepare(
    `SELECT trip, date, day, title, location, entry FROM logs
     WHERE user_id = ? AND (entry IS NOT NULL OR title IS NOT NULL OR location IS NOT NULL)`
  )
    .bind(userId)
    .all<LogRow>();
  // Dates are stored as client-formatted text (e.g. "10/28/2026"), so sort in code, not SQL.
  all.sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.trip.localeCompare(b.trip) || a.day - b.day);

  const modelMessages = [...history, { role: "user" as const, content: question }]
    .slice(-10)
    .map(({ role, content }) => ({ role, content }));

  // Step 1: a short call picks the places/trips/dates the question is about, so the answer
  // model only sees matching days. The small model mixes up days when given the whole journal.
  const locations = [...new Set(all.map((r) => r.location?.trim()).filter(Boolean))];
  // Names only: with date ranges listed, the model matched "26 Oct" to an unrelated trip's start date.
  const tripNames = [...new Set(all.map((r) => r.trip.trim()))];
  const convo = modelMessages.map((m) => `${m.role}: ${m.content.slice(0, 500)}`).join("\n");
  const picked = (await c.env.AI.run(MODEL, {
    messages: [
      {
        role: "system",
        content: `Today is ${fmtDate(new Date().toISOString())}. Decide which parts of a travel journal are needed to answer the user's LATEST question (earlier messages are context, e.g. for "there" or "that day").
Reply with JSON only, no other text: {"place": "...", "locations": [...], "trips": [...], "from": "YYYY-MM-DD", "to": "YYYY-MM-DD"}
- place: the place the question asks about, as a plain name (e.g. "Tarragona").
- locations: every entry from LOCATIONS that is the place asked about or inside it (a town in a region, a site in a city, a city in a country). Copy them exactly.
- trips: trip names from TRIPS that the question names. Copy them exactly.
- from / to: the date range the question asks about. For one day, use the same date for both.
Leave out any field the question doesn't restrict. If it isn't about a specific place, trip or time, reply {}.
Never guess a place or trip the user didn't mention. Keep the year the user wrote; if they wrote none, use the most recent past one.

Examples (today 29 Nov 2026):
"what did I do in Lisbon" -> {"place": "Lisbon", "locations": ["Lisbon, Portugal"]}
"where was I between 3 and 5 Sep 2026" -> {"from": "2026-09-03", "to": "2026-09-05"}
"what did I eat on 2 March" -> {"from": "2026-03-02", "to": "2026-03-02"}
"what did I do in Portugal in October" -> {"place": "Portugal", "locations": ["Lisbon, Portugal", "Porto, Portugal"], "from": "2026-10-01", "to": "2026-10-31"}
"what was my best meal" -> {}

LOCATIONS:
${locations.join("\n") || "(none)"}

TRIPS:
${tripNames.join("\n") || "(none)"}`,
      },
      { role: "user", content: convo },
    ],
    max_tokens: 300,
  }).catch(() => null)) as { response?: unknown } | null;
  const results = applyScope(all, grounded(parseScope(picked?.response), convo));

  const logText = results
    .map((r) => {
      const text = (r.entry ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
      return `[${r.trip} | ${fmtDate(r.date)} | Day ${r.day} | ${r.title ?? ""} | ${r.location ?? ""}] ${text}`;
    })
    .join("\n");

  const system = `You are Journee, a helpful assistant answering questions about the user's own travel journal.
Answer ONLY from the journal entries below. When you mention a visit, cite the trip name and date.
Write dates exactly as they appear in the journal (e.g. "3 Apr 2025"), in plain sentences. Never copy the bracketed [ … | … ] line headers.
Only include days that match what the user asked about: if they ask about a place, leave out days whose location and text are somewhere else, even on the same trip.
If a matching place appears on several days, mention each date. Answer in friendly, natural sentences, not bare lists of dates.
If the entries don't contain the answer, say you couldn't find it in their logs. Be concise.
For answers covering several days or places, you may use short markdown headings and bullet lists; keep short answers as plain sentences.
Each line is: [trip | date | day number | title | location] entry text.

JOURNAL:
${logText || "(no entries yet)"}`;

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
