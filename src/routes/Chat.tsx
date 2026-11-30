import { useCallback, useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useUser } from "@clerk/react";
import { IconMapPin } from "@tabler/icons-react";
import { Sparkles, ArrowUp, SquarePen, History, Trash2 } from "lucide-react";
import { chat, deleteChat, getChat, listChats } from "@/api";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";

type Source = { trip: string; day: number; date: string; title: string | null; location: string | null };
type Msg = { role: "user" | "assistant"; content: string; sources?: Source[] };
type ChatSummary = { id: string; title: string; updated_at: string };

const SUGGESTIONS = [
  "When did I last go to Japan?",
  "Which places did I visit in my latest trip?",
  "What did I eat on my trips?",
  "When was I at the beach?",
];

export default function Chat() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useUser();
  const { toast } = useToast();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ChatSummary | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const createdIdRef = useRef<string | null>(null); // chat we just created: don't reload it on navigate

  const refreshChats = useCallback(() => {
    listChats()
      .then(setChats)
      .catch((e) => console.error(e));
  }, []);

  useEffect(refreshChats, [refreshChats]);

  useEffect(() => {
    if (id && id === createdIdRef.current) return;
    createdIdRef.current = null;
    abortRef.current?.abort(); // switched chats mid-answer; the server still saves it
    setMessages([]);
    if (!id) return;
    let cancelled = false;
    getChat(id)
      .then((c) => !cancelled && setMessages(c.messages))
      .catch(() => {
        if (cancelled) return;
        toast({ variant: "destructive", title: "Couldn't open that chat." });
        navigate("/chat", { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [id, navigate, toast]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || streaming) return;
    setMessages((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "" }]);
    setInput("");
    setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const setLast = (patch: Partial<Msg>) => setMessages((m) => [...m.slice(0, -1), { ...m[m.length - 1], ...patch }]);
    try {
      const reader = (await chat({ id, message: q, signal: controller.signal }))
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let buf = "";
      let answer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = JSON.parse(line.slice(6));
          if (data.error) throw new Error("chat stream failed");
          if (data.id && !id) {
            createdIdRef.current = data.id;
            navigate(`/chat/${data.id}`, { replace: true });
          }
          if (data.response) {
            answer += data.response;
            setLast({ content: answer });
          }
          if (data.sources) setLast({ sources: data.sources });
          if (data.title) refreshChats();
        }
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      console.error(e);
      toast({ variant: "destructive", title: "Couldn't get an answer. Try again." });
      setMessages((m) => (m[m.length - 1].content ? m : m.slice(0, -2)));
    } finally {
      setStreaming(false);
      refreshChats();
    }
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    try {
      await deleteChat(target.id);
      setChats((c) => c.filter((x) => x.id !== target.id));
      if (target.id === id) navigate("/chat");
    } catch (e) {
      console.error(e);
      toast({ variant: "destructive", title: "Couldn't delete that chat." });
    }
  };

  const chatList = (
    <div className="flex min-h-0 flex-1 flex-col gap-1">
      <button
        onClick={() => {
          setHistoryOpen(false);
          navigate("/chat");
        }}
        className="mb-3 flex items-center gap-2 rounded-full px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
      >
        <SquarePen className="h-4 w-4" /> New chat
      </button>
      <span className="font-mono-label px-3 pb-1 text-[11px] uppercase text-muted-foreground">Recent</span>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {chats.length === 0 && <p className="px-3 text-sm italic text-muted-foreground/70">No chats yet</p>}
        {chats.map((c) => (
          <div
            key={c.id}
            className={cn(
              "group flex items-center rounded-full pr-1 transition-colors hover:bg-muted",
              c.id === id && "bg-muted"
            )}
          >
            <Link to={`/chat/${c.id}`} onClick={() => setHistoryOpen(false)} className="min-w-0 flex-1 truncate px-3 py-2 text-sm">
              {c.title}
            </Link>
            <button
              onClick={() => setDeleteTarget(c)}
              aria-label={`Delete chat ${c.title}`}
              className="rounded-full p-1.5 text-muted-foreground opacity-100 hover:text-foreground md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="flex h-full w-full">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border p-3 md:flex">{chatList}</aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-4 pt-3 md:hidden">
          <button onClick={() => setHistoryOpen(true)} aria-label="Chat history" className="rounded-full p-2 hover:bg-muted">
            <History className="h-5 w-5" />
          </button>
          <button onClick={() => navigate("/chat")} aria-label="New chat" className="rounded-full p-2 hover:bg-muted">
            <SquarePen className="h-5 w-5" />
          </button>
        </div>

        <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-4">
          <div className="flex-1 overflow-y-auto py-6">
            {messages.length === 0 ? (
              !id && (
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
              )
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
                        {m.content ? (
                          // ponytail: hand-rolled styles, swap for @tailwindcss/typography `prose` if this list grows
                          <div className="space-y-3 leading-relaxed [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_table]:w-full [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_ul]:list-disc [&_ul]:pl-6">
                            <Markdown remarkPlugins={[remarkGfm]}>{m.content}</Markdown>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Looking through your logs…</span>
                        )}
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
      </div>

      <Drawer open={historyOpen} onOpenChange={setHistoryOpen}>
        <DrawerContent className="h-[70dvh] px-3 pb-4">
          <DrawerHeader className="px-3">
            <DrawerTitle className="font-serif-display text-left italic">Chats</DrawerTitle>
          </DrawerHeader>
          {chatList}
        </DrawerContent>
      </Drawer>

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="w-[85vw] max-w-sm rounded-sm">
          <DialogHeader>
            <DialogTitle className="font-serif-display italic">Delete this chat?</DialogTitle>
            <DialogDescription>
              “{deleteTarget?.title}” will be removed from your history. This can't be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-3">
            <Button variant="outline" className="font-mono-label w-full rounded-sm text-xs uppercase" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              className="font-mono-label w-full rounded-sm bg-[hsl(var(--seal))] text-xs uppercase text-[hsl(var(--seal-foreground))]"
              onClick={confirmDelete}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
