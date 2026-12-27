import { endOfDay } from "@/domain/dates";
import { latinDigits } from "@/domain/digits";
import { DomainError } from "@/domain/errors";
import { MAX_AGOROT, parseShekels } from "@/domain/money";
import { cleanLabel, cleanName, cleanText } from "@/domain/text";

/**
 * Reads and checks form fields. Every problem names the field, so the message appears next to it.
 * The first problem ends the check: actions read the fields in the order they have on the page.
 */
export class Form {
  constructor(private readonly data: FormData) {}

  private raw(name: string) {
    const value = this.data.get(name);
    return typeof value === "string" ? cleanText(value) : "";
  }

  private short(name: string, max: number, value: string) {
    if (value.length > max) throw new DomainError("TOO_LONG", name, String(max));
    return value || null;
  }

  private required(name: string, value: string | null) {
    if (!value) throw new DomainError("REQUIRED", name);
    return value;
  }

  optional(name: string, max: number) {
    return this.short(name, max, this.raw(name));
  }

  text(name: string, max: number) {
    return this.required(name, this.optional(name, max));
  }

  optionalLine(name: string, max: number) {
    return this.short(name, max, cleanName(this.raw(name)));
  }

  /** A name, or another short text on one line. See `cleanName`. */
  line(name: string, max: number) {
    return this.required(name, this.optionalLine(name, max));
  }

  /** The name of a unit. See `cleanLabel`. */
  label(name: string, max: number) {
    return this.required(name, this.short(name, max, cleanLabel(this.raw(name))));
  }

  /** A hidden id. Missing ids are a broken page, not something the person can correct. */
  id(name: string) {
    const value = this.raw(name);
    if (!value || value.length > 64) throw new DomainError("NOT_FOUND");
    return value;
  }

  /** An id picked from a list on the form, such as a category. */
  choiceId(name: string) {
    const value = this.raw(name);
    if (!value) throw new DomainError("REQUIRED", name);
    if (value.length > 64) throw new DomainError("INVALID_CHOICE", name);
    return value;
  }

  /** The files somebody chose. A file field without one sends an empty file. */
  files(name: string) {
    return this.data.getAll(name).filter((value) => typeof value !== "string" && value.size > 0) as File[];
  }

  ids(name: string) {
    const values = this.data.getAll(name).map((value) => (typeof value === "string" ? cleanText(value) : ""));
    return [...new Set(values.filter((value) => value !== "" && value.length <= 64))].slice(0, 200);
  }

  /** At least one of several choices. */
  someIds(name: string) {
    const ids = this.ids(name);
    if (!ids.length) throw new DomainError("CHOOSE_ONE", name);
    return ids;
  }

  choice<T extends string>(name: string, options: readonly T[]): T {
    const value = this.raw(name);
    const found = options.find((option) => option === value);
    if (!found) throw new DomainError(value ? "INVALID_CHOICE" : "REQUIRED", name);
    return found;
  }

  checked(name: string) {
    return this.data.get(name) !== null;
  }

  price(name: string) {
    const agorot = parseShekels(this.text(name, 20));
    if (agorot === null) throw new DomainError("INVALID_PRICE", name);
    if (agorot > MAX_AGOROT) throw new DomainError("PRICE_TOO_HIGH", name, (MAX_AGOROT / 100).toLocaleString("en"));
    return agorot;
  }

  integer(name: string, min: number, max: number) {
    const value = latinDigits(this.text(name, 10));
    const number = Number(value);
    if (!/^\d+$/.test(value) || number < min || number > max) throw new DomainError("INVALID_NUMBER", name, `${min}-${max}`);
    return number;
  }

  /** The end of the chosen day, so "until 28 December" includes the whole day. */
  optionalDate(name: string) {
    const value = this.raw(name);
    if (!value) return null;
    const date = endOfDay(value);
    if (!date) throw new DomainError("INVALID_DATE", name);
    return date;
  }

  date(name: string) {
    const date = this.optionalDate(name);
    if (!date) throw new DomainError("REQUIRED", name);
    return date;
  }

  /** Names of units: "1, 2, 3" or one per line, with Arabic or Latin commas. */
  labels(name: string, maxItem: number) {
    const items = this.raw(name)
      .split(/[,،\n]/)
      .map(cleanLabel)
      .filter(Boolean);
    if (items.some((item) => item.length > maxItem)) throw new DomainError("TOO_LONG", name, String(maxItem));
    return [...new Set(items)];
  }

  /** The same, with at least one item. Only commas do not count. */
  someLabels(name: string, maxItem: number) {
    const items = this.labels(name, maxItem);
    if (!items.length) throw new DomainError("REQUIRED", name);
    return items;
  }
}
