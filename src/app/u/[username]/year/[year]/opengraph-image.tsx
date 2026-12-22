import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { watchingTime } from "@/components/profile/Stats";
import { getDb } from "@/db/client";
import { APP_NAME } from "@/lib/config";
import { Covers, loadCovers, SHARE_SIZE, ShareCard, Strip } from "@/lib/share-image";
import { parseYear } from "@/lib/year";
import { getYearPage } from "@/server/profiles/year";

export const alt = "A year in anime";
export const size = SHARE_SIZE;
export const contentType = "image/png";

// By default it would be cached for a year, long after its owner made the profile private.
const options = { ...size, headers: { "cache-control": "no-store" } };

const count = (n: number, one: string) =>
  `${new Intl.NumberFormat("en").format(n)} ${one}${n === 1 ? "" : "s"}`;

/** Always what a stranger may see, also when its owner asks for it: the picture gets shared. */
export default async function Image({
  params,
}: {
  params: Promise<{ username: string; year: string }>;
}) {
  await connection();
  const { username, year: text } = await params;
  const year = parseYear(text);
  const page = year && (await getYearPage(getDb(), { username, viewerId: null, year }));

  if (!page || page.kind !== "visible") {
    return new ImageResponse(
      <ShareCard>
        <div style={{ fontSize: 36 }}>{APP_NAME}</div>
        <div style={{ fontSize: 88 }}>{page ? "A private profile" : "Not found"}</div>
        <Strip seen={0} of={12} height={36} />
      </ShareCard>,
      options,
    );
  }

  const covers = await loadCovers(page.best.flatMap((show) => show.coverUrl ?? []));
  const facts = page.finished
    ? [
        `${count(page.finished, "show")} finished`,
        count(page.episodes, "episode"),
        ...(page.minutes >= 60 ? [watchingTime(page.minutes)] : []),
      ]
    : ["Nothing finished yet"];
  return new ImageResponse(
    <ShareCard>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div style={{ fontSize: page.username.length > 11 ? 56 : 80 }}>{`@${page.username}'s ${year}`}</div>
        <div style={{ fontSize: 32 }}>{APP_NAME}</div>
      </div>
      {covers.length > 0 ? <Covers urls={covers} /> : (
        <Strip seen={page.finished ? 8 : 0} of={12} height={36} />
      )}
      <div style={{ fontSize: 40 }}>{facts.join("  ·  ")}</div>
    </ShareCard>,
    options,
  );
}
