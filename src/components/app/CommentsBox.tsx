import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Empty, Loading, NativeSelect, errMsg } from "@/components/app/common";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CommentTarget, CommentThread, CommentVisibility } from "@/types";

export function MentionTextarea({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const people = useQuery({ queryKey: ["mentionable"], queryFn: () => api.comments.mentionable() });
  const m = value.match(/@([A-Za-z]*)$/);
  const options = m ? (people.data ?? []).filter((p) => p.name.toLowerCase().startsWith(m[1].toLowerCase())).slice(0, 5) : [];
  return (
    <div className="relative">
      <Textarea rows={2} value={value} placeholder={placeholder ?? "Write a comment… use @ to mention"} onChange={(e) => onChange(e.target.value)} />
      {options.length > 0 && <div className="absolute z-10 mt-1 w-56 rounded-md border bg-popover p-1 shadow-md">{options.map((p) => <button type="button" key={p.id} className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-muted" onClick={() => onChange(value.replace(/@[A-Za-z]*$/, `@${p.name} `))}>{p.name}</button>)}</div>}
    </div>
  );
}

const VIS_LABEL: Record<CommentVisibility, string> = { INTERNAL: "Internal", FUNDER: "Funder", FIRM: "Firm", ALL: "All" };
export function ThreadView({ t, invalidate }: { t: CommentThread; invalidate: () => void }) {
  const { can } = useAuthed();
  const [reply, setReply] = useState("");
  const r = useMutation({ mutationFn: () => api.comments.reply(t.id, reply), onSuccess: () => { setReply(""); invalidate(); }, onError: (e) => toast.error(errMsg(e)) });
  const res = useMutation({ mutationFn: (v: boolean) => api.comments.setResolved(t.id, v), onSuccess: invalidate, onError: (e) => toast.error(errMsg(e)) });
  return (
    <div className={cn("rounded-md border p-3", t.resolved && "bg-muted/50")}>
      <div className="mb-2 flex items-center gap-2 text-xs"><span className="truncate font-medium text-muted-foreground">{t.targetLabel}</span><Badge variant="outline" className="ml-auto">{VIS_LABEL[t.visibility]}</Badge>{t.resolved && <Badge variant="outline" className="border-transparent bg-success/15 text-success">Resolved</Badge>}</div>
      <ul className="space-y-2">{t.comments.map((c) => <li key={c.id} className="text-sm"><span className="font-medium">{c.author}</span> <span className="text-xs text-muted-foreground">{c.authorOrg} · {ago(c.createdAt)}</span><p className="whitespace-pre-wrap">{c.body.split(/(@[A-Z][a-z]+ [A-Z][a-z]+)/).map((p, i) => p.startsWith("@") ? <span key={i} className="font-medium text-teal">{p}</span> : p)}</p></li>)}</ul>
      <div className="mt-2 flex gap-2">
        {can("comment:create") && !t.resolved && <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); if (reply.trim()) r.mutate(); }}><div className="flex-1"><MentionTextarea value={reply} onChange={setReply} placeholder="Reply…" /></div><Button size="sm" variant="secondary" disabled={!reply.trim() || r.isPending}>Reply</Button></form>}
        {can("comment:resolve") && <Button size="sm" variant="ghost" onClick={() => res.mutate(!t.resolved)}>{t.resolved ? <><RotateCcw className="mr-1 h-3.5 w-3.5" />Reopen</> : <><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Resolve</>}</Button>}
      </div>
    </div>
  );
}

export function CommentsBox({ target, targetLabel, filter, compact }: { target: CommentTarget; targetLabel: string; filter: { modelId?: string; versionId?: string; lineId?: string }; compact?: boolean }) {
  const { can, session } = useAuthed();
  const qc = useQueryClient();
  const key = ["comments", filter];
  const q = useQuery({ queryKey: key, queryFn: () => api.comments.list(filter) });
  const [body, setBody] = useState("");
  const [vis, setVis] = useState<CommentVisibility>(session.scope.orgType === "CAMG" ? "INTERNAL" : "ALL");
  const invalidate = () => qc.invalidateQueries({ queryKey: ["comments"] });
  const c = useMutation({ mutationFn: () => api.comments.create({ target, targetLabel, visibility: vis, body }), onSuccess: () => { setBody(""); invalidate(); }, onError: (e) => toast.error(errMsg(e)) });
  const visOptions: CommentVisibility[] = session.scope.orgType === "CAMG" ? ["INTERNAL", "FUNDER", "FIRM", "ALL"] : session.scope.orgType === "FUNDER" ? ["FUNDER", "ALL"] : ["FIRM", "ALL"];
  return (
    <div className="space-y-3">
      {can("comment:create") && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); c.mutate(); }}>
          <MentionTextarea value={body} onChange={setBody} />
          <div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">Visible to</span><NativeSelect className="h-8 w-32" value={vis} onChange={(e) => setVis(e.target.value as CommentVisibility)}>{visOptions.map((v) => <option key={v} value={v}>{VIS_LABEL[v]}</option>)}</NativeSelect><Button size="sm" className="ml-auto" disabled={!body.trim() || c.isPending}>Comment</Button></div>
        </form>
      )}
      {q.isLoading ? <Loading /> : !q.data?.length ? (compact ? <p className="text-xs text-muted-foreground">No comments yet.</p> : <Empty title="No comments yet" />) : q.data.map((t) => <ThreadView key={t.id} t={t} invalidate={invalidate} />)}
    </div>
  );
}
