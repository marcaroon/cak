import "@fontsource-variable/overpass";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "Surabaya Drive", template: "%s | Surabaya Drive" },
  description: "Menyetir di jalan asli Surabaya, langsung dari browser. Mulai dari Jalan Tunjungan.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#131c18" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
