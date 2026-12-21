/** Checked in the browser too: a bigger upload would be cut off before reaching the server. */
export const MAX_EXPORT_BYTES = 4 * 1024 * 1024;

export const SOURCE_LABELS = {
  mal: "MyAnimeList",
  mal_xml: "MAL export file",
  anilist: "AniList",
} as const;
