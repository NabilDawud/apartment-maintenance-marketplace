import { latinDigits } from "./digits";

// Prices are stored as whole agorot (1 shekel = 100 agorot).
/** The highest price of an offer: one million shekels. */
export const MAX_AGOROT = 100_000_000;

const CURRENCY = String.raw`(?:₪|شيكل|شيقل|NIS|ILS|shekels?)`;
const aroundPrice = new RegExp(String.raw`^${CURRENCY}\s*|\s*${CURRENCY}$`, "gi");

// 1500 and 150,50 have one meaning, and so do 1,500.50 and 1 500,50. "1.500" or "0,500" could be two prices, so they are refused.
const forms = [/^\d+(?:[.,]\d{1,2})?$/, /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d{1,2})?$/, /^[1-9]\d{0,2}(?: \d{3})+(?:[.,]\d{1,2})?$/];

/** Returns agorot, or null when the text is not a price above zero, or could mean two prices. */
export function parseShekels(typed: string): number | null {
  const text = latinDigits(typed)
    .replace(/\p{Cf}/gu, "")
    .trim()
    .replace(aroundPrice, "")
    .replace(/[،٬]/g, ",")
    .replace("٫", ".")
    .replace(/\s/g, " ");
  if (!forms.some((form) => form.test(text))) return null;
  // Three digits behind a comma are thousands, one or two are agorot.
  const number = text.replace(/[ ,](?=\d{3})/g, "").replace(",", ".");
  return Math.round(Number(number) * 100) || null;
}

export function agorotToInput(agorot: number) {
  return (agorot / 100).toFixed(agorot % 100 ? 2 : 0);
}

const formats = {
  ar: new Intl.NumberFormat("ar-JO-u-nu-latn", { style: "currency", currency: "ILS" }),
  en: new Intl.NumberFormat("en-IL", { style: "currency", currency: "ILS" }),
};

export function formatMoney(agorot: number, locale: string) {
  return formats[locale === "en" ? "en" : "ar"].format(agorot / 100);
}
