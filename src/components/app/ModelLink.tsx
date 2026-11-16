import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { Model } from "@/types";
import { useAuthed } from "@/lib/session";

/** CAMG users open the builder; external users open the published view. */
export function ModelLink({ m, children, className }: { m: Model; children: ReactNode; className?: string }) {
  const { session } = useAuthed();
  return session.scope.orgType === "CAMG"
    ? <Link to="/models/$modelId" params={{ modelId: m.id }} className={className}>{children}</Link>
    : <Link to="/published/$versionId" params={{ versionId: m.latestVersionId }} className={className}>{children}</Link>;
}
