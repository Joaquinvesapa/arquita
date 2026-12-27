import { Badge } from "@arquita/ui/components/badge";
import { CircleX, Clock, TriangleAlert } from "@arquita/ui/components/icons";

import { CircleCheckIcon } from "@/components/gestion-icons";
import {
  CONSTANCIA_STATUS_LABELS,
  constanciaNote,
  type PersonConstancia,
} from "@/gestiones/constancia-inscripcion/vigencia";

/** Vigente / Vence pronto / Vencida / Nunca descargada: always icon + text, never color alone. */
export function ConstanciaStatusBadge({ constancia }: { constancia: PersonConstancia }) {
  const label = CONSTANCIA_STATUS_LABELS[constancia.status];
  switch (constancia.status) {
    case "ok":
      return (
        <Badge variant="success">
          <CircleCheckIcon aria-hidden="true" />
          {label}
        </Badge>
      );
    case "soon":
      return (
        <Badge variant="running">
          <TriangleAlert aria-hidden="true" />
          {label}
        </Badge>
      );
    case "expired":
      return (
        <Badge variant="failed">
          <CircleX aria-hidden="true" />
          {label}
        </Badge>
      );
    case "never":
      return (
        <Badge variant="queued">
          <Clock aria-hidden="true" />
          {label}
        </Badge>
      );
  }
}

/** The badge with its detail line ("Vigente hasta el 08/12/2026 (4 días)") under it. */
export function ConstanciaStatus({
  constancia,
  note,
}: {
  constancia: PersonConstancia;
  /** Extra line under the detail (e.g. "La peor de sus personas"). */
  note?: string;
}) {
  const detail = constanciaNote(constancia);
  return (
    <div className="flex flex-col items-start gap-0.5">
      <ConstanciaStatusBadge constancia={constancia} />
      {detail ? <small className="text-[13px] text-muted-foreground">{detail}</small> : null}
      {note ? <small className="text-[13px] text-muted-foreground">{note}</small> : null}
    </div>
  );
}

const PILL =
  "inline-flex items-center rounded-full border border-border-strong bg-secondary px-2 py-px text-xs font-semibold whitespace-nowrap text-muted-foreground";

const WHY = {
  marked: "Marcado como monotributista en su ficha",
  constancia: "Detectado como monotributista en una constancia anterior",
} as const;

/** "Monotributista" pill (S6): from the client's marking or from the latest constancia. */
export function MonotributistaPill({ why }: { why: "marked" | "constancia" | null }) {
  if (why === null) return null;
  return (
    <span className={PILL} title={WHY[why]}>
      Monotributista
    </span>
  );
}
