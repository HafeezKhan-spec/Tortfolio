import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader, Panel, errMsg } from "@/components/app/common";
import { TortForm } from "@/components/app/TortForm";
import { api } from "@/lib/api";

export const Route = createFileRoute("/_shell/library/new")({ head: () => ({ meta: [{ title: "Create tort – Tortfolio" }, { name: "description", content: "Add a tort to the library." }] }), component: NewTort });
function NewTort() {
  const navigate = useNavigate();
  const cats = useQuery({ queryKey: ["tort-categories"], queryFn: () => api.torts.categories() });
  const m = useMutation({ mutationFn: api.torts.create, onSuccess: (t) => { toast.success("Tort created – attach the tort paper and add profiles"); navigate({ to: "/library/$tortId", params: { tortId: t.id } }); }, onError: (e) => toast.error(errMsg(e)) });
  return (<><PageHeader title="Create tort" description="The tort paper can be attached after creation." /><Panel className="max-w-3xl"><TortForm categories={cats.data ?? []} onSubmit={(t) => m.mutate(t)} pending={m.isPending} error={m.error} submitLabel="Create tort" onCancel={() => navigate({ to: "/library" })} /></Panel></>);
}
