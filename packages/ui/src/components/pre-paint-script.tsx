"use client";

/**
 * Inline script that must run before the first paint (theme, sidebar state).
 * The server copy is plain JavaScript and runs while the HTML is parsed. React never
 * runs a script it creates on the client (for example after a client navigation into a
 * layout) and warns about it, so the client copy is an inert `application/json` data
 * block. The `type` difference between server and client is expected, hence
 * `suppressHydrationWarning`.
 */
export const prePaintScriptType: "application/json" | undefined =
  typeof window === "undefined" ? undefined : "application/json";

function PrePaintScript({ html }: { html: string }) {
  return (
    <script
      suppressHydrationWarning
      type={prePaintScriptType}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export { PrePaintScript };
