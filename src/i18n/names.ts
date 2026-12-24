type Named = { nameAr: string; nameEn: string };

/** Trades and areas are stored in both languages. */
export const nameIn = (locale: string, item: Named) => (locale === "en" ? item.nameEn : item.nameAr);

export const namesIn = (locale: string, items: Named[]) => items.map((item) => nameIn(locale, item)).join(locale === "en" ? ", " : "، ");

/**
 * Keeps a name in its own direction inside a sentence of the other language, so that
 * "برج الزيتون, unit 4" does not come out in the wrong order.
 */
export const isolate = (text: string) => `\u2068${text}\u2069`;
