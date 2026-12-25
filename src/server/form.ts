import { endOfDay } from "@/domain/dates";
import { latinDigits } from "@/domain/digits";
import { DomainError } from "@/domain/errors";
import { parseShekels } from "@/domain/money";

/**
 * Reads and checks form fields. Every problem names the field, so the message appears next to it.
 * The first problem ends the check: actions read the fields in the order they have on the page.
 */
export class Form {
  constructor(private readonly data: FormData) {}

  private raw(name: string) {
    const value = this.data.get(name);
    return typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";
  }

  optional(name: string, max: number) {
    const value = this.raw(name);
    if (value.length > max) throw new DomainError("TOO_LONG", name, String(max));
    return value || null;
  }

  text(name: string, max: number) {
    const value = this.optional(name, max);
    if (!value) throw new DomainError("REQUIRED", name);
    return value;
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

  ids(name: string) {
    return [...new Set(this.data.getAll(name).filter((value): value is string => typeof value === "string" && value !== "" && value.length <= 64))].slice(0, 200);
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

  /** "1, 2, 3" or one per line, with Arabic or Latin commas. */
  list(name: string, maxItem: number) {
    const items = this.raw(name)
      .split(/[,،\n]/)
      .map((item) => item.trim().replace(/\s+/g, " "))
      .filter(Boolean);
    if (items.some((item) => item.length > maxItem)) throw new DomainError("TOO_LONG", name, String(maxItem));
    return [...new Set(items)];
  }

  /** The same, with at least one item. Only commas do not count. */
  someItems(name: string, maxItem: number) {
    const items = this.list(name, maxItem);
    if (!items.length) throw new DomainError("REQUIRED", name);
    return items;
  }
}
