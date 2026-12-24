import { testDatabaseUrl } from "./url";

// Set before the app's modules load, so they can never reach another database.
process.env.DATABASE_URL = testDatabaseUrl();
process.env.BETTER_AUTH_SECRET = "only-for-tests-only-for-tests-only-for-tests";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
