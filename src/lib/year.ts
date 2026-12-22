/** The year in an address, or null if it is not one. */
export const parseYear = (text: string) => (/^(19|20|21)\d\d$/.test(text) ? Number(text) : null);
