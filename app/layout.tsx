import type { Metadata, Viewport } from "next";
import { GRAPHITE } from "./kalo/theme";
import { SCREENS, startImage } from "./kalo/start-images";
import "./globals.css";
import "./styles/learning.css";
import "./styles/screens.css";
import "./styles/mascot.css";

// One look for every device: Graphit, dark. Old kalo-design and kalo-appearance cookies are ignored.
export const metadata: Metadata = {
  title: "Kalo",
  description: "Deine Karteikarten, Lernrunden und fälligen Wiederholungen.",
  applicationName: "Kalo",
  manifest: "/kalo-brown.webmanifest",
  appleWebApp: { capable: true, title: "Kalo", startupImage: SCREENS.map(startImage) },
  // Next only writes the newer name of this mark; iOS shows the start pictures with the old one.
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: { icon: "/kalo-gesicht-48.png", apple: { url: "/kalo-gesicht-180.png", sizes: "180x180" } },
};

export const viewport: Viewport = {
  themeColor: GRAPHITE,
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="de-CH"><head><link rel="preload" href="/fonts/hanken-grotesk.woff2" as="font" type="font/woff2" crossOrigin="anonymous" /><link rel="preload" href="/fonts/source-serif-4.woff2" as="font" type="font/woff2" crossOrigin="anonymous" /></head><body>{children}</body></html>;
}
