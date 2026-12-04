import type { Metadata, Viewport } from "next";
import { GRAPHITE } from "./kalo/theme";
import "./globals.css";
import "./styles/learning.css";
import "./styles/screens.css";

// One look for every device: Graphit, dark. Old kalo-design and kalo-appearance cookies are ignored.
export const metadata: Metadata = {
  title: "Kalo",
  description: "Deine Karteikarten, Lernrunden und fälligen Wiederholungen.",
  applicationName: "Kalo",
  manifest: "/kalo-brown.webmanifest",
  appleWebApp: { capable: true, title: "Kalo" },
  icons: { icon: "/kalo-brown-48.png", apple: { url: "/kalo-brown-180.png", sizes: "180x180" } },
};

export const viewport: Viewport = {
  themeColor: GRAPHITE,
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="de-CH"><body>{children}</body></html>;
}
