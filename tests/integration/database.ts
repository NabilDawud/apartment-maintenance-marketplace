import { execFileSync } from "node:child_process";
import { testDatabaseUrl } from "./url";

/** Runs once: applies new migrations, the way production does. Tests only add data and never empty the database. */
export default function setup() {
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: "pipe",
  });
}
