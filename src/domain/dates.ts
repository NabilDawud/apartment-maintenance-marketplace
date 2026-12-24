export const TIME_ZONE = "Asia/Gaza";

function offsetMinutes(instant: Date) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "longOffset" })
    .formatToParts(instant)
    .find((part) => part.type === "timeZoneName")!.value;
  const [, sign, hours, minutes] = /GMT([+-])(\d{2}):(\d{2})/.exec(name) ?? [];
  return sign ? (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) : 0;
}

/** The last moment of a day picked in a date field ("2026-12-28"), in local time. Null if it is not a date. */
export function endOfDay(typed: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typed);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
  if (utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return new Date(utc.getTime() - offsetMinutes(utc) * 60_000);
}

const inputFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** The value a date field needs to show this date. */
export function dateInput(date: Date) {
  return inputFormat.format(date);
}

const tag = (locale: string) => (locale === "en" ? "en-GB" : "ar-JO-u-nu-latn");

const formats = new Map<string, Intl.DateTimeFormat>();
function format(date: Date, locale: string, options: Intl.DateTimeFormatOptions) {
  const key = `${locale}${JSON.stringify(options)}`;
  let formatter = formats.get(key);
  if (!formatter) formats.set(key, (formatter = new Intl.DateTimeFormat(tag(locale), { timeZone: TIME_ZONE, ...options })));
  return formatter.format(date);
}

export function formatDate(date: Date, locale: string) {
  return format(date, locale, { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(date: Date, locale: string) {
  return format(date, locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
