import { generateVAPIDKeys } from "web-push";
import { photoKey } from "./photo-shop";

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

const pushKeys = generateVAPIDKeys();

/** What the app needs to run on a test database. */
export const testSettings = (databaseUrl: string) => ({
  DATABASE_URL: databaseUrl,
  BETTER_AUTH_SECRET: "only-for-tests-only-for-tests-only-for-tests",
  BETTER_AUTH_URL: "http://localhost:3000",
  RESEND_API_KEY: "only-for-tests",
  MAIL_FROM: "Siyana <no-reply@example.test>",
  // Nobody listens there, so no test can send a real mail. Tests that read mail open a mailbox of their own.
  RESEND_BASE_URL: "http://127.0.0.1:1",
  VAPID_PUBLIC_KEY: pushKeys.publicKey,
  VAPID_PRIVATE_KEY: pushKeys.privateKey,
  // The same for notifications on devices.
  PUSH_TEST_ORIGIN: "http://127.0.0.1:1",
  // The same for photos.
  BLOB_READ_WRITE_TOKEN: photoKey,
  VERCEL_BLOB_API_URL: "http://127.0.0.1:1",
  VERCEL_BLOB_RETRIES: "0",
});
