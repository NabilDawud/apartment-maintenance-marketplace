import { latinDigits } from "./digits";

const ordinals: Record<string, number> = Object.fromEntries(
  [
    ["first", "اول", "اولي", "حادي"],
    ["second", "ثاني", "ثانيه"],
    ["third", "ثالث", "ثالثه"],
    ["fourth", "رابع", "رابعه"],
    ["fifth", "خامس", "خامسه"],
    ["sixth", "سادس", "سادسه"],
    ["seventh", "سابع", "سابعه"],
    ["eighth", "ثامن", "ثامنه"],
    ["ninth", "تاسع", "تاسعه"],
    ["tenth", "عاشر", "عاشره"],
    ["eleventh"],
    ["twelfth"],
  ].flatMap((words, index) => words.map((word) => [word, index + 1])),
);
const fillers = ["the", "floor", "storey", "story", "level", "طابق", "دور", "ارض"];
const ground = ["g", "gf", "ground", "ارضي"];
const below = ["b", "basement", "cellar", "underground", "قبو", "تسويه", "بدروم", "سرداب", "تحت"];
const mezzanine = ["mezzanine", "ميزانين"];

/** One way to write each Arabic word: without vowel signs, without "ال", and with the letters people mix up made the same. */
const wordsOf = (text: string) =>
  latinDigits(text)
    .toLowerCase()
    .replace(/[\u064b-\u0652\u0640\u200b-\u200f]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\u2212/g, "-")
    .split(/[\s.,،()]+/)
    .filter(Boolean)
    .map((word) => word.replace(/^ال/, ""));

/**
 * The floor somebody typed: "3", "٣", "ground", "الطابق الثالث" or "B1". Below the ground the number is negative.
 * `isClear` says whether every word was understood. Null for anything else, like "roof".
 */
export function readFloor(typed: string): { number: number; isClear: boolean } | null {
  let number: number | null = null;
  let [isGround, isBelow, isMezzanine, isClear] = [false, false, false, true];
  for (const word of wordsOf(typed)) {
    // An Arabic keyboard can leave the minus sign behind the number.
    const digits = /^(b?)(-?)(\d+)(?:st|nd|rd|th|(-))?$/.exec(word);
    const value = digits ? Number(digits[3]) * (digits[2] || digits[4] ? -1 : 1) : ordinals[word];
    if (value !== undefined) {
      if (digits?.[1]) isBelow = true;
      if (number === null) number = value;
      else isClear = false;
    } else if (word === "عشر" && number !== null && number > 0 && number < 10) number += 10;
    else if (ground.includes(word)) isGround = true;
    else if (below.includes(word)) isBelow = true;
    else if (mezzanine.includes(word)) isMezzanine = true;
    else if (!fillers.includes(word)) isClear = false;
  }
  if (isBelow) return { number: -(Math.abs(number ?? 1) || 1), isClear };
  if (number !== null) return { number, isClear: isClear && !isGround && !isMezzanine };
  if (isGround) return { number: 0, isClear };
  if (isMezzanine) return { number: 0.5, isClear };
  // A number inside a word, such as "A3" or "12-13".
  const hidden = /\d+/.exec(latinDigits(typed));
  return hidden ? { number: Number(hidden[0]), isClear: false } : null;
}

/** The number for a text such as "Floor 3". Null when the words of the owner read better: "roof", "ground", "B1" or "3, on the left". */
export function floorToShow(typed: string) {
  const floor = readFloor(typed);
  const isNumber = /^\s*-?\d+\s*$/.test(latinDigits(typed));
  return floor?.isClear && (floor.number >= 1 || isNumber) ? floor.number : null;
}
