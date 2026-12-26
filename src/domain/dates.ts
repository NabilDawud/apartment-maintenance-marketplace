import { DomainError } from "./errors";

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
  // The difference at that moment itself counts. On the day before the clocks change, it is another one a few hours later.
  const near = new Date(utc.getTime() - offsetMinutes(utc) * 60_000);
  return new Date(utc.getTime() - offsetMinutes(near) * 60_000);
}

const inputFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** The value a date field needs to show this date. */
export function dateInput(date: Date) {
  return inputFormat.format(date);
}

const DAYS_AHEAD = 365;

/** The last day the forms accept, a year from now. Later years are slips of the keyboard. */
export function furthestDay(now = new Date()) {
  return endOfDay(dateInput(new Date(now.getTime() + DAYS_AHEAD * 86_400_000)))!;
}

/** The days a date field offers. The server checks them again with `assertUpcoming`. */
export const upcomingDays = (now = new Date()) => ({ min: dateInput(now), max: dateInput(furthestDay(now)) });

/** Days for offers and visits lie between today and a year from now. */
export function assertUpcoming(day: Date | null, field: string, now = new Date()) {
  if (!day) return;
  if (day <= now) throw new DomainError("DATE_IN_PAST", field);
  if (day > furthestDay(now)) throw new DomainError("DATE_TOO_FAR", field);
}

/** Whether a visit day is over. The first version saved the first moment of a day, this one saves the last. */
export const isDayPassed = (day: Date, now = new Date()) => endOfDay(dateInput(day))! <= now;

// Egypt, because Jordan and Palestine write كانون الأول for ديسمبر.
const tag = (locale: string) => (locale === "en" ? "en-GB" : "ar-EG-u-nu-latn");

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
