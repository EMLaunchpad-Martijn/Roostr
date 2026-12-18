import type { Metadata, Viewport } from "next";
import "@fontsource-variable/lexend";
import "./globals.css";

export const metadata: Metadata = {
  // Nodig voor het logo in het voorbeeld als iemand een link deelt.
  metadataBase: new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000"),
  title: "Roostr",
  description: "Maak samen het lessenrooster van je school.",
  // Op het startscherm van een iPhone: als app, met de naam Roostr.
  appleWebApp: { capable: true, title: "Roostr", statusBarStyle: "default" },
  openGraph: { title: "Roostr", description: "Maak samen het lessenrooster van je school.", siteName: "Roostr", locale: "nl_BE", type: "website" },
};

export const viewport: Viewport = { themeColor: "#00195e" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nl-BE" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
