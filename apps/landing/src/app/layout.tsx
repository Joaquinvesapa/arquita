import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter, Source_Serif_4 } from "next/font/google";

import "./globals.css";

const fontSans = Inter({ variable: "--font-inter", subsets: ["latin"] });
const fontSerif = Source_Serif_4({ variable: "--font-source-serif", subsets: ["latin"] });
const fontMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

const title = "Arquita · Una gestión de ARCA, para todos tus clientes juntos";
const description =
  "Para contadores: elegís una gestión de ARCA y Arquita la hace para todos tus clientes. Dejá de entrar cliente por cliente.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000"),
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_AR",
    siteName: "Arquita",
    url: "/",
    title,
    description,
  },
  twitter: { card: "summary_large_image" },
};

// Only the light theme was designed: without a ThemeProvider nothing sets the dark class, and this
// tells the browser not to darken the page on its own.
export const viewport: Viewport = { colorScheme: "only light", themeColor: "#f8f5ff" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es-AR"
      className={`${fontSans.variable} ${fontSerif.variable} ${fontMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
