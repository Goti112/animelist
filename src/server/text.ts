/** Postgres refuses text with null bytes, which a crafted address can carry. */
export const withoutNulls = (text: string) => text.replaceAll("\0", "");
