import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { APP_NAME } from "@/lib/config";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.BETTER_AUTH_URL || "http://localhost:3000"),
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description:
    "Track the anime you watch, rate it with half points, and bring your list over from MyAnimeList or AniList.",
};

/** The bar around the page takes the colour of the header. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#181c1f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded focus:bg-mark focus:px-3 focus:py-2 focus:text-on-mark"
        >
          Skip to content
        </a>
        <noscript>
          <p className="bg-mark px-4 py-2 text-center text-on-mark">
            {APP_NAME} needs JavaScript to sign you in and save your changes.
          </p>
        </noscript>
        <SiteHeader />
        {/* A screen tall without the header: the footer starts out of sight, so nothing that loads moves it. */}
        <div id="content" className="flex flex-1 flex-col min-h-[calc(100svh-3rem)]">
          {children}
        </div>
        <SiteFooter />
      </body>
    </html>
  );
}
