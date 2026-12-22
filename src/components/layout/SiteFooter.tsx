import { APP_NAME } from "@/lib/config";

/**
 * The words matter beyond what they say: Safari paints nothing, not even the header, until a
 * page has some 200 characters or its scripts have loaded, and some pages arrive as skeletons.
 */
export function SiteFooter() {
  return (
    <footer className="border-t pb-20 sm:pb-0">
      <div className="mx-auto flex w-full max-w-[68rem] flex-col gap-2 px-4 py-6 text-sm text-muted sm:px-6">
        <p className="max-w-prose">
          {APP_NAME} is a diary for the anime you watch: keep your place in every show, rate it with
          half points, see what airs each day of the week, and bring your list over from MyAnimeList
          or AniList.
        </p>
        <p>
          Anime data and covers from{" "}
          <a href="https://anilist.co" className="text-link">
            AniList
          </a>
          .
        </p>
      </div>
    </footer>
  );
}
