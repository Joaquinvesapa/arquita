import { cn } from "@arquita/ui/lib/utils";

/** Arquita's arch-and-door mark, drawn in currentColor. The tile behind it belongs to the caller. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("size-[84%]", className)}
    >
      <path d="M5.5 19V11a6.5 6.5 0 0 1 13 0v8" />
      <path d="M9.5 19v-6a2.5 2.5 0 0 1 5 0v6z" fill="currentColor" />
      <path d="M3.5 19h17" />
    </svg>
  );
}
