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

/** Fills the width of its column; `sizes` says how wide that is, to download no more than needed. */
export function CoverFill({
  url,
  sizes = "(min-width: 640px) 160px, 45vw",
  eager = false,
}: {
  url: string | null;
  sizes?: string;
  eager?: boolean;
}) {
  const small = url && sized(url, 0);
  return (
    <div className="aspect-[5/7] w-full overflow-hidden rounded bg-line">
      {url && (
        // eslint-disable-next-line @next/next/no-img-element -- next/image leaves srcSet out when unoptimized
        <img
          // `src` goes last: Safari starts on it as soon as it is set, whatever comes after.
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          width={230}
          height={322}
          className="size-full object-cover"
          sizes={sizes}
          srcSet={small !== url ? `${small} 230w, ${url} 460w` : undefined}
          src={url}
        />
      )}
    </div>
  );
}

export function displayTitle(anime: { titleEnglish: string | null; titleRomaji: string }) {
  return anime.titleEnglish ?? anime.titleRomaji;
}
