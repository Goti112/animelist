export const SCORE_CATEGORIES = ["story", "animation", "music", "characters"] as const;
export type ScoreCategory = (typeof SCORE_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ScoreCategory, string> = {
  story: "Story",
  animation: "Animation",
  music: "Music",
  characters: "Characters",
};
