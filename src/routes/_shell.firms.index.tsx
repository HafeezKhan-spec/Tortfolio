import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Empty, PageHeader, Panel, QueryState, StatusBadge, errMsg } from "@/components/app/common";
import { FirmForm } from "@/components/app/FirmForm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";

export const Route = createFileRoute("/_shell/firms/")({ head: () => ({ meta: [{ title: "Handling Law Firms – Tortfolio" }, { name: "description", content: "Handling law firm profiles." }] }), component: Firms });
function Firms() {
  const { can } = useAuthed(); const qc = useQueryClient(); const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["firms"], queryFn: () => api.firms.list() });
  const create = useMutation({ mutationFn: api.firms.create, onSuccess: () => { toast.success("Firm created"); setOpen(false); qc.invalidateQueries({ queryKey: ["firms"] }); }, onError: (e) => toast.error(errMsg(e)) });
  return (<>
    <PageHeader title="Handling Law Firms" actions={can("firm:edit") && <Button onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" />Add firm</Button>} />
    <Panel bodyClassName="p-0"><QueryState q={q} empty={(d) => !d.length && <Empty title="No firms" />}>{(rows) => (
      <Table><TableHeader><TableRow><TableHead>Firm</TableHead><TableHead>Website</TableHead><TableHead>Summary</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Tort profiles</TableHead><TableHead className="text-right">Published models</TableHead></TableRow></TableHeader>
        <TableBody>{rows.map((f) => <TableRow key={f.id}><TableCell><Link to="/firms/$firmId" params={{ firmId: f.id }} className="font-medium hover:text-teal">{f.name}</Link></TableCell><TableCell><a href={f.website} target="_blank" rel="noreferrer" className="text-teal hover:underline">{f.website.replace(/^https?:\/\//, "")}</a></TableCell><TableCell className="max-w-md truncate text-muted-foreground">{f.summary}</TableCell><TableCell><StatusBadge status={f.status} /></TableCell><TableCell className="num text-right">{f.profileCount}</TableCell><TableCell className="num text-right">{f.publishedModelCount}</TableCell></TableRow>)}</TableBody></Table>
    )}</QueryState></Panel>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Add handling law firm</DialogTitle></DialogHeader><FirmForm onSubmit={(f) => create.mutate(f)} onCancel={() => setOpen(false)} pending={create.isPending} /></DialogContent></Dialog>
  </>);
}
