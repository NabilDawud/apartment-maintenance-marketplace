import { latinDigits } from "./digits";

// Prices are stored as whole agorot (1 shekel = 100 agorot).
const MAX_AGOROT = 100_000_000;

/** Returns agorot, or null when the text is not a price above zero. */
export function parseShekels(typed: string): number | null {
  const text = latinDigits(typed).trim().replace("٫", ".").replace(/[,٬](?=\d{3}(\D|$))/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return null;
  const agorot = Math.round(Number(text) * 100);
  return agorot > 0 && agorot <= MAX_AGOROT ? agorot : null;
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
