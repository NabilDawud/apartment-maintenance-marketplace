import { describe, expect, test } from "vitest";
import { formatCode, newJoinCode, normalizeCode } from "@/domain/codes";

describe("join codes", () => {
  test.each([
    ["a1b2c3d4e5", "A1B2C3D4E5"],
    [" A1B2C 3D4E5 ", "A1B2C3D4E5"],
    ["k7qm-3xwt", "K7QM3XWT"],
    ["٧٣٤٥", "7345"],
    ["۷۳۴۵", "7345"],
    ["", ""],
  ])("%j is read as %j", (typed, code) => expect(normalizeCode(typed)).toBe(code));

  test("new codes are 8 characters without look-alikes, and differ", () => {
    const codes = Array.from({ length: 200 }, newJoinCode);
    for (const code of codes) expect(code).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
    expect(new Set(codes).size).toBe(200);
  });

  test("codes are shown in groups that can be typed back", () => {
    expect(formatCode("K7QM3XWT")).toBe("K7QM-3XWT");
    expect(formatCode("A1B2C3D4E5")).toBe("A1B2C-3D4E5");
    expect(normalizeCode(formatCode("K7QM3XWT"))).toBe("K7QM3XWT");
  });
});
