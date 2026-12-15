import { Toaster } from "@gestion-arca/ui/components/sonner";
import { ThemeProvider } from "@gestion-arca/ui/components/theme-provider";
import type { Metadata } from "next";
import { IBM_Plex_Mono, Inter, Source_Serif_4 } from "next/font/google";

import "./globals.css";

const fontSans = Inter({ variable: "--font-inter", subsets: ["latin"] });
const fontSerif = Source_Serif_4({ variable: "--font-source-serif", subsets: ["latin"] });
const fontMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Arquita",
  description: "Gestiones masivas en ARCA para estudios contables.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es-AR"
      className={`${fontSans.variable} ${fontSerif.variable} ${fontMono.variable}`}
      suppressHydrationWarning
    >
      <body>
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
