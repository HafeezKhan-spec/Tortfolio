import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { Bot, Loader2, Send } from "lucide-react";
import { PageHeader, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { AiMessage } from "@/types";

export const Route = createFileRoute("/_shell/ai")({ head: () => ({ meta: [{ title: "AI Assistant – Tortfolio" }, { name: "description", content: "Ask read-only questions about models and torts." }] }), component: Ai });
const EXAMPLES = ["Which models include AWKO Social Media?", "How did Paraquat cost per case change this year?", "Which models are currently published?"];
function Ai() {
  const [msgs, setMsgs] = useState<AiMessage[]>([]); const [q, setQ] = useState(""); const end = useRef<HTMLDivElement>(null);
  const ask = useMutation({ mutationFn: (question: string) => api.ai.ask(question, msgs), onSuccess: (m) => setMsgs((x) => [...x, m]), onError: (e) => setMsgs((x) => [...x, { id: `err${x.length}`, role: "assistant", content: `Sorry – ${errMsg(e)}`, createdAt: new Date().toISOString() }]) });
  const send = (text: string) => { if (!text.trim()) return; setMsgs((x) => [...x, { id: `u${x.length}`, role: "user", content: text, createdAt: new Date().toISOString() }]); setQ(""); ask.mutate(text); };
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length, ask.isPending]);
  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-3xl flex-col">
      <PageHeader title="AI Assistant" description="Read-only. Answers only use records you have permission to see; it cannot create, edit, approve or publish." />
      <div className="flex-1 space-y-4 overflow-y-auto rounded-lg border bg-card p-4 shadow-card">
        {!msgs.length && <div className="flex h-full flex-col items-center justify-center gap-3 text-center"><Bot className="h-10 w-10 text-teal" /><p className="text-sm text-muted-foreground">Try one of these:</p>{EXAMPLES.map((e) => <button key={e} onClick={() => send(e)} className="rounded-full border px-3 py-1.5 text-sm hover:border-teal hover:text-teal">{e}</button>)}</div>}
        {msgs.map((m) => (
          <div key={m.id} className={cn("flex", m.role === "user" && "justify-end")}>
            <div className={cn("max-w-[85%] rounded-lg px-3 py-2 text-sm", m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted")}>
              <p className="whitespace-pre-wrap">{m.content}</p>
              {!!m.links?.length && <div className="mt-2 flex flex-wrap gap-1.5">{m.links.map((l) => <a key={l.to} href={l.to} className="rounded border bg-card px-2 py-0.5 text-xs text-teal hover:border-teal">{l.label} →</a>)}</div>}
            </div>
          </div>))}
        {ask.isPending && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Thinking…</div>}
        <div ref={end} />
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(q); }}><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about models, torts or firms…" /><Button disabled={!q.trim() || ask.isPending}><Send className="h-4 w-4" /></Button></form>
    </div>
  );
}
