import { ImageResponse } from "next/og";
import { INK, MARK } from "@/lib/share-image";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The same drawing as `icon.svg`; iOS rounds the corners itself. */
export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        gap: 10,
        background: INK,
      }}
    >
      {[MARK, MARK, "#59636b"].map((color, i) => (
        <div key={i} style={{ width: 31, height: 90, borderRadius: 6, background: color }} />
      ))}
    </div>,
    size,
  );
}
