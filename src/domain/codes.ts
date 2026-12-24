import { randomInt } from "node:crypto";
import { latinDigits } from "./digits";

// No 0/O, 1/I/L: people read these codes to each other over the phone.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function newJoinCode() {
  return Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

/** Reads a code however it was typed: any case, with spaces or dashes, with Arabic digits. */
export function normalizeCode(typed: string) {
  return latinDigits(typed).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** K7QM3XWT -> K7QM-3XWT */
export function formatCode(code: string) {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)}-${code.slice(half)}`;
}
