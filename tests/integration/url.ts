try {
  process.loadEnvFile();
} catch {
  // No .env file: TEST_DATABASE_URL comes from the shell.
}

/** Tests add accounts and requests, so they only accept a database whose name ends in "_test". */
export function testDatabaseUrl(value = process.env.TEST_DATABASE_URL) {
  if (!value) throw new Error("Set TEST_DATABASE_URL to a PostgreSQL database whose name ends in _test (see README.md).");
  const name = new URL(value).pathname.slice(1);
  if (!name.endsWith("_test")) throw new Error(`Refusing to run tests on the database "${name}": its name has to end in _test.`);
  return value;
}
