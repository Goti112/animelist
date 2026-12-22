import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/config";

/** Lets phones and computers install the site, to open it like any other app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: APP_NAME,
    short_name: APP_NAME,
    description: "Keep your place in every anime you watch.",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f6f7",
    theme_color: "#14181b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My list", url: "/list" },
      { name: "This week", url: "/season" },
      { name: "Search", url: "/search" },
    ],
  };
}
