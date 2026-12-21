import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AccountLinks } from "@/components/layout/AccountLinks";
import { APP_NAME } from "@/lib/config";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Track and rate your anime.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <header className="border-b">
          <nav className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3 text-sm">
            <Link href="/" className="font-semibold">
              {APP_NAME}
            </Link>
            <Link href="/search">Search</Link>
            <Link href="/list">My list</Link>
            <Link href="/import">Import</Link>
            <AccountLinks />
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
