import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Empty, NativeSelect, PageHeader, QueryState } from "@/components/app/common";
import { ThreadView } from "@/components/app/CommentsBox";
import { api } from "@/lib/api";

export const Route = createFileRoute("/_shell/comments")({ head: () => ({ meta: [{ title: "Comments – Tortfolio" }, { name: "description", content: "All comment threads you can see." }] }), component: Comments });
function Comments() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<"open" | "resolved" | "all">("open");
  const [model, setModel] = useState("");
  const models = useQuery({ queryKey: ["models", {}], queryFn: () => api.models.list() });
  const q = useQuery({ queryKey: ["comments", { status, model }], queryFn: () => api.comments.list({ modelId: model || undefined, resolved: status === "all" ? undefined : status === "resolved" }) });
  return (<>
    <PageHeader title="Comments" description="Threads on model versions, lines and fields. Reply and resolve here, or add new comments from a model." actions={<><NativeSelect className="w-56" value={model} onChange={(e) => setModel(e.target.value)}><option value="">All models</option>{models.data?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</NativeSelect><NativeSelect className="w-36" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="open">Open</option><option value="resolved">Resolved</option><option value="all">All</option></NativeSelect></>} />
    <QueryState q={q} empty={(d) => !d.length && <Empty title="No comments" />}>{(ts) => <div className="max-w-4xl space-y-3">{ts.map((t) => <ThreadView key={t.id} t={t} invalidate={() => qc.invalidateQueries({ queryKey: ["comments"] })} />)}</div>}</QueryState>
  </>);
}
