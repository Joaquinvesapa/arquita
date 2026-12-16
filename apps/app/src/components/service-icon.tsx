import { LayoutGrid } from "@arquita/ui/components/icons";

import { FileIcon, SheetIcon } from "@/components/gestion-icons";
import type { ServiceIconName } from "@/lib/services-catalog";

/** Icon of an ARCA service, decorative (the service title names it). */
export function ServiceIcon({ icon, className }: { icon: ServiceIconName; className?: string }) {
  if (icon === "sheet") return <SheetIcon className={className} aria-hidden="true" />;
  if (icon === "file") return <FileIcon className={className} aria-hidden="true" />;
  return <LayoutGrid className={className} aria-hidden="true" />;
}
