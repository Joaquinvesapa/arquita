"use client";

import { prePaintScriptType } from "@gestion-arca/ui/components/pre-paint-script";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import * as React from "react";

/**
 * Follows the system theme by default; the choice is remembered (class strategy).
 * next-themes renders its pre-paint script inside this provider: on the client it is an
 * inert data block so React does not warn about a script it would never run.
 */
function ThemeProvider({ children, ...props }: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      scriptProps={{ type: prePaintScriptType }}
      {...props}
    >
      {children}
    </NextThemesProvider>
  );
}

export { ThemeProvider };
