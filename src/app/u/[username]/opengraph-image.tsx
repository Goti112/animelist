import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { APP_NAME } from "@/lib/config";
import { SHARE_SIZE, ShareCard, Strip } from "@/lib/share-image";
import { formatScore } from "@/server/list/score";
import { getProfilePage } from "@/server/profiles/page";

export const alt = "Anime profile";
export const size = SHARE_SIZE;
export const contentType = "image/png";

const number = new Intl.NumberFormat("en");

// By default it would be cached for a year, long after its owner made the profile private.
const options = { ...size, headers: { "cache-control": "no-store" } };

/** As data URLs. One that fails is left out: given its address, it would break the picture. */
async function loadCovers(urls: string[]): Promise<string[]> {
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

/** Always what a stranger may see, also when its owner asks for it: the picture gets shared. */
export default async function Image({ params }: { params: Promise<{ username: string }> }) {
  await connection();
  const { username } = await params;
  const profile = await getProfilePage(getDb(), { username, viewerId: null });

  if (profile?.kind !== "visible") {
    return new ImageResponse(
      <ShareCard>
        <div style={{ fontSize: 36 }}>{APP_NAME}</div>
        <div style={{ fontSize: 88 }}>{profile ? "A private profile" : "Not found"}</div>
        <Strip seen={0} of={12} height={36} />
      </ShareCard>,
      options,
    );
  }

  const { stats, favorites } = profile;
  const covers = await loadCovers(favorites.flatMap((entry) => entry.coverUrl ?? []).slice(0, 6));
  const facts = [
    `${number.format(stats.byStatus.completed)} completed`,
    `${number.format(stats.episodes)} episodes`,
    ...(stats.averageX10 === null ? [] : [`${formatScore(stats.averageX10)} average`]),
  ];
  return new ImageResponse(
    <ShareCard>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div style={{ fontSize: 80 }}>{`@${profile.username}`}</div>
        <div style={{ fontSize: 32 }}>{APP_NAME}</div>
      </div>
      {covers.length > 0 ? (
        <div style={{ display: "flex", gap: 16 }}>
          {covers.map((url) => (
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
      ) : (
        <Strip seen={8} of={12} height={36} />
      )}
      <div style={{ fontSize: 40 }}>{facts.join("  ·  ")}</div>
    </ShareCard>,
    options,
  );
}
