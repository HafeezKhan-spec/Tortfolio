// Per-recipient publish links for one published version: generate, copy, revoke and regenerate.
// Each link opens only this published model for that one person and stays valid until revoked.
// The full link is shown once, when generated; the server keeps only its hash.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Link2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Panel, QueryState, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { ago, dateTime } from "@/lib/format";

export function PublishLinksPanel({ versionId }: { versionId: string }) {
  const qc = useQueryClient();
  const [fresh, setFresh] = useState<Record<string, string>>({});
  const q = useQuery({ queryKey: ["publish-links", versionId], queryFn: () => api.publishLinks.list(versionId) });
  const reload = () => qc.invalidateQueries({ queryKey: ["publish-links", versionId] });
  const copy = (url: string) => { void navigator.clipboard.writeText(url).then(() => toast.success("Link copied – paste it into your email"), () => toast.error("Could not copy. Select the link and copy it manually.")); };
  const create = useMutation({
    mutationFn: (userId: string) => api.publishLinks.create(versionId, userId),
    onSuccess: (r, userId) => { setFresh((f) => ({ ...f, [userId]: r.url })); copy(r.url); reload(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const revoke = useMutation({
    mutationFn: (a: { linkId: string; userId: string }) => api.publishLinks.revoke(a.linkId),
    onSuccess: (_, a) => { setFresh((f) => { const n = { ...f }; delete n[a.userId]; return n; }); toast.success("Link revoked – it stops working at once"); reload(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Panel title="Publish links" className="mt-6" bodyClassName="p-0">
      <p className="px-5 pt-3 text-xs text-muted-foreground">One secure link per authorised recipient. It opens only this published model, works until you revoke it, and is shown in full only when generated. Regenerating replaces the old link.</p>
      <QueryState q={q} empty={(rows) => !rows.length && <p className="px-5 py-4 text-sm text-muted-foreground">No active users in this version's audience yet. Add contacts to the funder or firm first.</p>}>{(rows) => (
        <table className="mt-2 w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">Recipient</th><th className="text-left font-medium">Link</th><th className="text-left font-medium">Last used</th><th /></tr></thead>
          <tbody>{rows.map((r) => {
            const active = r.link?.active; const url = fresh[r.userId];
            return (
              <tr key={r.userId} className="border-t align-top">
                <td className="px-4 py-2"><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.email} · {r.orgName}</div></td>
                <td className="py-2 pr-3 text-xs">
                  {url ? <div className="flex max-w-md gap-1.5"><Input readOnly value={url} className="h-8 font-mono text-[11px]" onFocus={(e) => e.currentTarget.select()} /><Button size="sm" variant="outline" onClick={() => copy(url)}><Copy className="mr-1 h-3.5 w-3.5" />Copy link</Button></div>
                    : active ? <span>Active since {dateTime(r.link!.createdAt)} · by {r.link!.createdBy}</span>
                    : r.link ? <span className="text-muted-foreground">Revoked {dateTime(r.link.revokedAt)}{r.link.revokedBy ? ` by ${r.link.revokedBy}` : ""}</span>
                    : <span className="text-muted-foreground">No link yet</span>}
                </td>
                <td className="py-2 text-xs text-muted-foreground">{r.link?.lastUsedAt ? `${ago(r.link.lastUsedAt)} · ${r.link.useCount} use${r.link.useCount === 1 ? "" : "s"}` : "Never"}</td>
                <td className="whitespace-nowrap py-1.5 pr-3 text-right">
                  {active
                    ? <><Button size="sm" variant="ghost" disabled={create.isPending} onClick={() => confirm(`Regenerate ${r.name}'s link? The current link stops working.`) && create.mutate(r.userId)}><RefreshCw className="mr-1 h-3.5 w-3.5" />Regenerate</Button>
                      <Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => confirm(`Revoke ${r.name}'s link? They lose access through it at once.`) && revoke.mutate({ linkId: r.link!.id, userId: r.userId })}><Trash2 className="mr-1 h-3.5 w-3.5" />Revoke</Button></>
                    : <Button size="sm" variant="outline" disabled={create.isPending} onClick={() => create.mutate(r.userId)}><Link2 className="mr-1 h-3.5 w-3.5" />Generate link</Button>}
                </td>
              </tr>
            );
          })}</tbody></table>
      )}</QueryState>
    </Panel>
  );
}
