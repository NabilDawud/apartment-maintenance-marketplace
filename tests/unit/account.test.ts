import { expect, test } from "vitest";
import { safeReturnPath } from "@/domain/account";

test.each(["/dashboard", "/requests/abc?view=finished", "/join/K7QM-3XWT"])("%s is a page to return to", (path) => expect(safeReturnPath(path)).toBe(path));

test.each([undefined, null, "", "dashboard", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/a\\b", ["/a", "/b"]])("%j is ignored", (path) =>
  expect(safeReturnPath(path)).toBeNull());
