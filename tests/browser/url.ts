import { testDatabaseUrl } from "../integration/url";

/** The browser tests have a corner of the test database for themselves: only the trades and areas of a new installation. */
export const schema = "browser_tests";

export function browserDatabaseUrl() {
  const url = new URL(testDatabaseUrl());
  url.searchParams.set("schema", schema);
  return url.toString();
}
