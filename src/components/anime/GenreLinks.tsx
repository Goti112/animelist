import Link from "next/link";
import { genreHref } from "@/lib/genre";

export function GenreLinks({ names, current }: { names: string[]; current?: string }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {names.map((name) => (
        <li key={name}>
          <Link
            href={genreHref(name)}
            aria-current={name === current ? "page" : undefined}
            className="btn btn-sm font-medium aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper"
          >
            {name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
