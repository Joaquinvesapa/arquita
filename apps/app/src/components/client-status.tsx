import { Badge } from "@gestion-arca/ui/components/badge";
import { CircleX, Clock, Lock } from "@gestion-arca/ui/components/icons";

import { CREDENTIAL_STATUS_LABELS, type CredentialStatus } from "@/lib/credential-status";

/** Key state of a client: always icon + text, never color alone. */
export function KeyStatus({ status }: { status: CredentialStatus }) {
  const label = CREDENTIAL_STATUS_LABELS[status];
  if (status === "rejected") {
    return (
      <Badge variant="failed">
        <CircleX aria-hidden="true" />
        {label}
      </Badge>
    );
  }
  if (status === "untested") {
    return (
      <Badge variant="queued">
        <Clock aria-hidden="true" />
        {label}
      </Badge>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
      <Lock className="size-4" aria-hidden="true" />
      {label}
    </span>
  );
}

/** "Activo" / "Inactivo" pill. */
export function ActivePill({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-center rounded-full border border-input bg-secondary px-2 py-px text-xs font-semibold whitespace-nowrap text-muted-foreground">
      {active ? "Activo" : "Inactivo"}
    </span>
  );
}
