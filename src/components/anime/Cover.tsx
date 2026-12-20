import Image from "next/image";

/** AniList already serves sized covers, so they skip Next.js image optimization. */
export function Cover({ url, width }: { url: string | null; width: number }) {
  const height = Math.round(width * 1.42);
  if (!url) {
    return <div style={{ width, height }} className="shrink-0 rounded bg-zinc-200 dark:bg-zinc-800" />;
  }
  return (
    <Image
      src={url}
      alt=""
      width={width}
      height={height}
      unoptimized
      className="shrink-0 rounded object-cover"
      style={{ width, height }}
    />
  );
}

export function displayTitle(anime: { titleEnglish: string | null; titleRomaji: string }) {
  return anime.titleEnglish ?? anime.titleRomaji;
}
