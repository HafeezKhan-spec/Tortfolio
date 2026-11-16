import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import { date } from "@/lib/format";
import { errMsg } from "@/components/app/common";
import type { DocumentKind, DocumentRef } from "@/types";

/** Permission-controlled document list with upload/download. */
export function DocumentList({ entityType, entityId, kind, uploadLabel = "Upload document" }: { entityType: DocumentRef["entityType"]; entityId: string; kind: DocumentKind; uploadLabel?: string }) {
  const { can } = useAuthed(); const qc = useQueryClient(); const ref = useRef<HTMLInputElement>(null);
  const q = useQuery({ queryKey: ["docs", entityType, entityId], queryFn: () => api.documents.list({ entityType, entityId }) });
  const inv = () => { qc.invalidateQueries({ queryKey: ["docs", entityType, entityId] }); qc.invalidateQueries({ queryKey: ["tort"] }); qc.invalidateQueries({ queryKey: ["firm"] }); };
  const up = useMutation({ mutationFn: (file: File) => api.documents.upload({ file, kind, entityType, entityId }), onSuccess: () => { toast.success("Uploaded"); inv(); }, onError: (e) => toast.error(errMsg(e)) });
  const rm = useMutation({ mutationFn: (id: string) => api.documents.remove(id), onSuccess: inv, onError: (e) => toast.error(errMsg(e)) });
  const open = async (id: string) => { try { window.open(await api.documents.getDownloadUrl(id), "_blank"); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-2">
      {q.data?.length ? <ul className="divide-y rounded-md border">{q.data.map((d) => (
        <li key={d.id} className="flex items-center gap-3 px-3 py-2 text-sm"><FileText className="h-4 w-4 text-muted-foreground" /><button className="truncate text-left font-medium text-teal hover:underline" onClick={() => open(d.id)}>{d.name}</button>
          <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">{d.kind.replace("_", " ").toLowerCase()} · {d.sizeKb} KB · {date(d.uploadedAt)}</span>
          {can("document:upload") && <button aria-label="Delete document" onClick={() => confirm(`Delete ${d.name}?`) && rm.mutate(d.id)}><Trash2 className="h-4 w-4 text-destructive" /></button>}</li>))}</ul> : <p className="text-sm text-muted-foreground">No documents.</p>}
      {can("document:upload") && <><input ref={ref} type="file" accept=".pdf,.doc,.docx" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) up.mutate(f); e.target.value = ""; }} /><Button size="sm" variant="outline" onClick={() => ref.current?.click()} disabled={up.isPending}><Upload className="mr-1.5 h-4 w-4" />{uploadLabel}</Button></>}
    </div>
  );
}
