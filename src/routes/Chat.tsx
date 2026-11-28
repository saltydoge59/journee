import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { IconMapPin } from "@tabler/icons-react";
import { Sparkles, ArrowUp } from "lucide-react";
import { chat } from "@/api";
import { useToast } from "@/hooks/use-toast";

type Source = { trip: string; day: number; date: string; title: string | null; location: string | null };
type Msg = { role: "user" | "assistant"; content: string; sources?: Source[] };

// Model ends answers with "SOURCES: 3, 4" (ids into the sources list sent first by /api/chat).
const SOURCES_RE = /\n?\s*SOURCES:([^\n]*)/;
const stripSources = (text: string) => text.split(SOURCES_RE)[0].trimEnd();

const SUGGESTIONS = [
  "When did I last go to Japan?",
  "Which places did I visit in my latest trip?",
  "What did I eat on my trips?",
  "When was I at the beach?",
];

export default function Chat() {
  const { user } = useUser();
  const { toast } = useToast();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || streaming) return;
    const history: Msg[] = [...messages, { role: "user", content: q }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setStreaming(true);
    try {
      // Strip SOURCES lines and card data from history sent back to the model.
      const reader = (await chat(history.map(({ role, content }) => ({ role, content }))))
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let buf = "";
      let all: Source[] = [];
      let answer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
          const data = JSON.parse(line.slice(6));
          if (data.sources) {
            all = data.sources;
            continue;
          }
          answer += data.response ?? "";
          const text = answer;
          setMessages((m) => [...m.slice(0, -1), { role: "assistant", content: text }]);
        }
      }
      const ids = [...new Set((answer.match(SOURCES_RE)?.[1] ?? "").match(/\d+/g)?.map(Number) ?? [])];
      const sources = ids.filter((i) => all[i]).slice(0, 6).map((i) => all[i]);
      setMessages((m) => [...m.slice(0, -1), { role: "assistant", content: stripSources(answer), sources }]);
    } catch (e) {
      console.error(e);
      toast({ variant: "destructive", title: "Couldn't get an answer. Try again." });
      setMessages((m) => (m[m.length - 1].content ? m : m.slice(0, -2)));
    } finally {
      setStreaming(false);
    }
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col px-4">
      <div className="flex-1 overflow-y-auto py-6">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center gap-8">
            <h1 className="font-serif-display text-4xl italic sm:text-5xl">
              <span className="bg-gradient-to-r from-sky-500 via-violet-500 to-rose-400 bg-clip-text text-transparent">
                Hi{user?.firstName ? ` ${user.firstName}` : ""},
              </span>
              <br />
              <span className="text-muted-foreground">where have you been?</span>
            </h1>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-2xl bg-muted p-4 text-left text-sm text-foreground transition-colors hover:bg-muted/70"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="ml-auto max-w-[80%] whitespace-pre-wrap rounded-3xl bg-muted px-5 py-3">
                  {m.content}
                </div>
              ) : (
                <div key={i} className="flex gap-3">
                  <Sparkles
                    className={`mt-1 h-5 w-5 shrink-0 text-violet-500 ${streaming && i === messages.length - 1 ? "animate-pulse" : ""}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="whitespace-pre-wrap leading-relaxed">
                      {stripSources(m.content) || <span className="text-muted-foreground">Looking through your logs…</span>}
                    </div>
                    {!!m.sources?.length && (
                      <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
                        {m.sources.map((s) => (
                          <Link
                            key={`${s.trip}-${s.day}`}
                            to={`/day?${new URLSearchParams({
                              day: new Date(s.date).toLocaleDateString("en-us"),
                              trip: s.trip,
                              num: String(s.day),
                            })}`}
                            className="flex w-48 shrink-0 flex-col gap-1 rounded-2xl bg-muted p-3 transition-colors hover:bg-muted/70"
                          >
                            <span className="font-mono-label truncate text-[11px] uppercase text-muted-foreground">
                              {new Date(s.date).toLocaleDateString("en-us", { month: "short", day: "numeric", year: "numeric" })} · {s.trip}
                            </span>
                            <span className="truncate text-sm text-foreground">{s.title || "Untitled day"}</span>
                            {s.location && (
                              <span className="flex min-w-0 items-center gap-1 font-mono-label text-xs text-muted-foreground">
                                <IconMapPin aria-hidden className="h-3 w-3 shrink-0" />
                                <span className="truncate">{s.location}</span>
                              </span>
                            )}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="mb-4 flex items-end gap-2 rounded-[28px] border border-border bg-card px-5 py-2 shadow-sm focus-within:border-foreground/30"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          rows={1}
          placeholder="Ask about your trips"
          aria-label="Ask about your trips"
          className="max-h-40 flex-1 resize-none bg-transparent py-2 outline-none placeholder:text-muted-foreground [field-sizing:content]"
        />
        <button
          type="submit"
          disabled={!input.trim() || streaming}
          aria-label="Send"
          className="mb-1 rounded-full bg-foreground p-2 text-background transition-opacity disabled:opacity-30"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
