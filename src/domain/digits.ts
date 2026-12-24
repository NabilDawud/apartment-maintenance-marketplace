/** Arabic keyboards type ٠-٩ (or ۰-۹). Everything is stored and shown with Latin digits. */
export function latinDigits(text: string) {
  return text.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 0xf));
}
