/** "Slice of Life" is at /genre/slice-of-life. */
export const genreSlug = (name: string) => name.toLowerCase().replaceAll(" ", "-");

export const genreHref = (name: string) => `/genre/${genreSlug(name)}`;
