import Link from "next/link";
import type { ReactNode } from "react";
import { CoverFill, displayTitle } from "./Cover";

export interface CardShow {
  anilistId: number;
  titleRomaji: string;
  titleEnglish: string | null;
  coverUrl: string | null;
}

/** A cover with its title, and whatever the page wants to say below. */
export function ShowCard({ show, children }: { show: CardShow; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Link href={`/anime/${show.anilistId}`} className="group flex flex-col gap-2">
        <CoverFill url={show.coverUrl} />
        <span className="line-clamp-2 text-[0.9375rem] leading-snug font-semibold group-hover:underline">
          {displayTitle(show)}
        </span>
      </Link>
      {children}
    </div>
  );
}
