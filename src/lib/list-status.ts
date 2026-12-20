import type { ListStatus } from "@/db/schema";

/** In tab order. */
export const LIST_STATUSES = [
  "watching",
  "completed",
  "planning",
  "paused",
  "dropped",
] as const satisfies readonly ListStatus[];

export const STATUS_LABELS: Record<ListStatus, string> = {
  watching: "Watching",
  completed: "Completed",
  planning: "Plan to watch",
  paused: "On hold",
  dropped: "Dropped",
};

export function isListStatus(value: unknown): value is ListStatus {
  return LIST_STATUSES.includes(value as ListStatus);
}
