// The last step of a build on Vercel: applies new migrations to the live database.
// When one fails, the build fails too, and the version before stays online.
import { spawnSync } from "node:child_process";

const { VERCEL_ENV, DATABASE_URL_UNPOOLED } = process.env;

if (VERCEL_ENV !== "production") {
  console.log("This is not a production build, so no database was changed.");
} else if (!DATABASE_URL_UNPOOLED) {
  console.error("DATABASE_URL_UNPOOLED is missing. Migrations need Neon's direct address, the one without -pooler.");
  process.exitCode = 1;
} else {
  // Neon's free databases sleep when nobody uses them. Waking up can take longer than the 5 seconds Prisma waits by itself.
  const url = new URL(DATABASE_URL_UNPOOLED);
  url.searchParams.set("connect_timeout", "30");
  const { status } = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url.href },
    stdio: "inherit",
  });
  if (status !== 0) {
    console.error("The database could not be updated, so this version does not go online. See docs/online.md, “When a migration fails”.");
    process.exitCode = 1;
  }
}
