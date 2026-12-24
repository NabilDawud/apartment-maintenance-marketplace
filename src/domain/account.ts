export const MAX_NAME = 80;
export const PASSWORD_LENGTH = { min: 8, max: 128 };

/** A path to return to after logging in. Anything that could lead to another site is dropped. */
export function safeReturnPath(path: string | string[] | undefined | null) {
  if (typeof path !== "string" || !/^\/(?![/\\])[^\s\\]*$/.test(path)) return null;
  return path;
}
