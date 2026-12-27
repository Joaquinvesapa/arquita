import { Badge } from "@arquita/ui/components/badge";
import { CircleX, Clock, LoaderCircle, TriangleAlert } from "@arquita/ui/components/icons";

import { CircleCheckIcon, HourglassIcon } from "@/components/gestion-icons";
import { phaseLabel } from "@/gestiones/metas";
import { OVERALL_LABELS, type OverallState, type Phase } from "@/lib/gestion-states";

const spin = "animate-spin motion-reduce:animate-none";

/** State of one job: always icon + text, never color alone. */
export function PhaseBadge({ phase, operation }: { phase: Phase; operation?: string }) {
  const label = phaseLabel(phase, operation);
  switch (phase) {
    case "queue":
      return (
        <Badge variant="queued">
          <Clock aria-hidden="true" />
          {label}
        </Badge>
      );
    case "turn":
      return (
        <Badge variant="queued">
          <HourglassIcon aria-hidden="true" />
          {label}
        </Badge>
      );
    case "login":
      return (
        <Badge variant="running">
          <LoaderCircle className={spin} aria-hidden="true" />
          {label}
        </Badge>
      );
    case "down":
      return (
        <Badge variant="running">
          <LoaderCircle className={spin} aria-hidden="true" />
          {label}
        </Badge>
      );
    case "done":
      return (
        <Badge variant="success">
          <CircleCheckIcon aria-hidden="true" />
          {label}
        </Badge>
      );
    case "fail":
      return (
        <Badge variant="failed">
          <CircleX aria-hidden="true" />
          {label}
        </Badge>
      );
  }
}

/** State of a whole gestión. */
export function OverallBadge({ state }: { state: OverallState }) {
  const label = OVERALL_LABELS[state];
  switch (state) {
    case "running":
      return (
        <Badge variant="running">
          <LoaderCircle className={spin} aria-hidden="true" />
          {label}
        </Badge>
      );
    case "completed":
      return (
        <Badge variant="success">
          <CircleCheckIcon aria-hidden="true" />
          {label}
        </Badge>
      );
    case "partial":
      return (
        <Badge variant="failed">
          <TriangleAlert aria-hidden="true" />
          {label}
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="failed">
          <CircleX aria-hidden="true" />
          {label}
        </Badge>
      );
  }
}

/** Thin progress bar with its accessible value. */
export function ProgressBar({
  done,
  total,
  label,
  tone,
  thick = false,
}: {
  done: number;
  total: number;
  label: string;
  tone: "running" | "ok" | "err";
  thick?: boolean;
}) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  const fill =
    tone === "ok" ? "bg-status-success" : tone === "err" ? "bg-status-failed" : "bg-primary";
  return (
    <div
      className={`overflow-hidden rounded-full border border-border bg-secondary ${thick ? "h-2.5" : "h-1.5"}`}
    >
      <progress className="sr-only" aria-label={label} value={done} max={Math.max(total, 1)} />
      <span aria-hidden="true" className={`block h-full ${fill}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function progressTone(state: OverallState): "running" | "ok" | "err" {
  return state === "completed" ? "ok" : state === "running" ? "running" : "err";
}
