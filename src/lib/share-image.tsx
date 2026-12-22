import type { ReactNode } from "react";

// Image generation knows nothing of the stylesheet: these repeat its colours.
export const INK = "#14181b";
export const PAPER = "#f4f5f7";
export const MARK = "#ffd52e";

export const SHARE_SIZE = { width: 1200, height: 630 };

/** A strip of episodes, the first ones seen. */
export function Strip({ seen, of, height }: { seen: number; of: number; height: number }) {
  return (
    <div style={{ display: "flex", width: "100%", height, gap: 8 }}>
      {Array.from({ length: of }, (_, i) => (
        <div
          key={i}
          style={{ flex: 1, borderRadius: 4, background: i < seen ? MARK : "#d9dee2" }}
        />
      ))}
    </div>
  );
}

export function ShareCard({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 64,
        background: PAPER,
        color: INK,
      }}
    >
      {children}
    </div>
  );
}

/** As data URLs. One that fails is left out: given its address, it would break the picture. */
export async function loadCovers(urls: string[]): Promise<string[]> {
  const loaded = await Promise.all(
    urls.map(async (url) => {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
        const type = response.headers.get("content-type") ?? "";
        if (!response.ok || !/^image\/(png|jpeg)$/.test(type)) return null;
        return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`;
      } catch {
        return null;
      }
    }),
  );
  return loaded.filter((cover) => cover !== null);
}

/** A row of covers, up to six; `urls` from `loadCovers`. */
export function Covers({ urls }: { urls: string[] }) {
  return (
    <div style={{ display: "flex", gap: 16 }}>
      {urls.map((url) => (
        // eslint-disable-next-line @next/next/no-img-element -- drawn into a picture, not a page
        <img
          key={url}
          src={url}
          alt=""
          width={164}
          height={232}
          style={{ objectFit: "cover", borderRadius: 8 }}
        />
      ))}
    </div>
  );
}
