import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthLayout } from "@/components/app/AuthLayout";
import { FieldError, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { McpConfirmationView } from "@/lib/api/contracts";

export const Route = createFileRoute("/mcp/confirm/$id")({
  head: () => ({ meta: [{ title: "Confirm action – Tortfolio" }, { name: "description", content: "Confirm a Claude action in Tortfolio." }] }),
  component: ConfirmAction,
});

function ConfirmAction() {
  const { id } = Route.useParams();
  const { session, loading } = useSession();
  const [row, setRow] = useState<McpConfirmationView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!session) { window.location.assign(`/login?next=${encodeURIComponent(`/mcp/confirm/${id}`)}`); return; }
    void api.mcp.confirmation(id).then(setRow).catch((e) => setError(errMsg(e)));
  }, [id, loading, session]);

  const decide = async (approve: boolean) => {
    setBusy(true); setError("");
    try {
      const next = approve ? await api.mcp.approve(id) : await api.mcp.reject(id);
      setRow((r) => r ? { ...r, status: next.status } : r);
    } catch (e) { setError(errMsg(e)); }
    setBusy(false);
  };

  return (
    <AuthLayout title="Confirm Claude action" subtitle="Claude cannot approve this action. Review the preview, then confirm or reject it.">
      <div className="space-y-4 text-sm">
        {error && <FieldError>{error}</FieldError>}
        {!row && !error && <p className="text-muted-foreground">Loading the proposed action…</p>}
        {row && <>
          <p><span className="text-muted-foreground">Action</span> <span className="font-medium">{row.tool}</span></p>
          <p><span className="text-muted-foreground">Status</span> {row.status}</p>
          <p><span className="text-muted-foreground">Expires</span> {new Date(row.expiresAt).toLocaleString()}</p>
          <pre className="max-h-72 overflow-auto rounded-md border bg-muted/40 p-3 text-xs">{JSON.stringify(row.preview, null, 2)}</pre>
          {row.status === "PENDING" && <div className="flex gap-2">
            <Button className="flex-1" disabled={busy} onClick={() => decide(true)}>Confirm action</Button>
            <Button className="flex-1" variant="outline" disabled={busy} onClick={() => decide(false)}>Reject</Button>
          </div>}
          {row.status === "APPROVED" && <p>Confirmed. Return to Claude and ask it to continue. The action will run once.</p>}
          {row.status === "USED" && <p>This action has already been completed.</p>}
          {row.status === "REJECTED" && <p>This action was rejected and will not run.</p>}
        </>}
      </div>
    </AuthLayout>
  );
}
