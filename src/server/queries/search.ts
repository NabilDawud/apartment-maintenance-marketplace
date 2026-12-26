import { cleanName } from "@/domain/text";

export const MAX_SEARCH = 100;

/** A filter for texts that contain these words. Null when nothing was typed. */
export function containing(typed: string) {
  // The database reads % and _ as "anything". Somebody who types them means the letters.
  const contains = cleanName(typed).slice(0, MAX_SEARCH).replace(/[\\%_]/g, "\\$&");
  return contains ? ({ contains, mode: "insensitive" } as const) : null;
}
