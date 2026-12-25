/** A text without control characters. Nobody can see them, and the database refuses the null character. */
export const cleanText = (typed: string) => typed.replace(/\r\n/g, "\n").replace(/[^\P{Cc}\n\t]/gu, "").trim();

/**
 * A name on one line, written so that two names which look the same are the same:
 * without invisible characters, and without accents or vowel marks that have no letter to stand on.
 */
export const cleanName = (typed: string) =>
  typed
    .replace(/[^\S\ufeff]+/g, " ")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/(^| )\p{M}+/gu, "$1")
    .replace(/ +/g, " ")
    .trim()
    .normalize("NFC");
