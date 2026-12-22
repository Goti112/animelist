import Image from "next/image";

/** AniList keeps each cover in several widths; `medium` is 230 pixels wide, `large` 460. */
function sized(url: string, width: number) {
  return width <= 115 ? url.replace("/cover/large/", "/cover/medium/") : url;
}

/** Already served sized, so covers skip Next.js image optimization. */
export function Cover({ url, width }: { url: string | null; width: number }) {
  const height = Math.round(width * 1.42);
  if (!url) return <div style={{ width, height }} className="shrink-0 rounded bg-line" />;
  return (
    <Image
      src={sized(url, width)}
      alt=""
      width={width}
      height={height}
      unoptimized
      className="shrink-0 rounded bg-line object-cover"
      style={{ width, height }}
    />
  );
}

/** Fills the width of its column. */
export function CoverFill({ url, eager = false }: { url: string | null; eager?: boolean }) {
  return (
    <div className="aspect-[5/7] w-full overflow-hidden rounded bg-line">
      {url && (
        <Image
          src={url}
          alt=""
          width={230}
          height={322}
          unoptimized
          loading={eager ? "eager" : "lazy"}
          className="size-full object-cover"
        />
      )}
    </div>
  );
}

export function displayTitle(anime: { titleEnglish: string | null; titleRomaji: string }) {
  return anime.titleEnglish ?? anime.titleRomaji;
}
