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
