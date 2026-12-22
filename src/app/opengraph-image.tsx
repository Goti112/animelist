import { ImageResponse } from "next/og";
import { APP_NAME } from "@/lib/config";
import { MARK, SHARE_SIZE, ShareCard, Strip } from "@/lib/share-image";

export const alt = `${APP_NAME}: keep your place in every anime you watch`;
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    <ShareCard>
      <div style={{ fontSize: 36, fontWeight: 700 }}>{APP_NAME}</div>
      <div style={{ display: "flex", flexWrap: "wrap", fontSize: 104, lineHeight: 1.1 }}>
        <span>Keep your place in every&nbsp;</span>
        <span style={{ background: MARK, padding: "0 16px" }}>anime</span>
        <span>&nbsp;you watch</span>
      </div>
      <Strip seen={8} of={12} height={36} />
    </ShareCard>,
    size,
  );
}
