import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import type { TestProject } from "vitest/node";
import { openMailbox } from "../integration/mailbox";
import { openPhotoShop } from "../integration/photo-shop";
import { openPushService } from "../integration/push-service";
import { testDatabaseUrl, testSettings } from "../integration/url";
import { browserDatabaseUrl, schema } from "./url";

declare module "vitest" {
  export interface ProvidedContext {
    appUrl: string;
    /** Where the mails of the app arrive. Empty for an app that was already running. */
    mailUrl: string;
    /** Where the notifications for devices arrive. Empty for an app that was already running. */
    pushUrl: string;
    /** Where the photos are stored. Empty for an app that was already running. */
    photoUrl: string;
  }
}

async function freePort() {
  const server = createServer().listen(0);
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  return port;
}

/** Runs once: starts the app that `next build` made, on a new and nearly empty database. */
export default async function setup(project: TestProject) {
  const node = (args: string[], url = browserDatabaseUrl()) => execFileSync(process.execPath, args, { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  // An app that already runs on this database, such as `next dev`, does not have to be built after every change.
  const running = process.env.TEST_APP_URL;
  if (!running) {
    const db = new PrismaClient({ datasourceUrl: testDatabaseUrl() });
    await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await db.$disconnect();
  }
  node(["node_modules/prisma/build/index.js", "migrate", "deploy"]);
  node(["prisma/seed.mjs"]);
  project.provide("mailUrl", "");
  project.provide("pushUrl", "");
  project.provide("photoUrl", "");
  if (running) return project.provide("appUrl", running);

  const mailbox = await openMailbox();
  project.provide("mailUrl", mailbox.url);
  const pushService = await openPushService();
  project.provide("pushUrl", pushService.url);
  const photoShop = await openPhotoShop();
  project.provide("photoUrl", photoShop.url);
  const port = await freePort();
  const appUrl = `http://localhost:${port}`;
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    env: { ...process.env, ...testSettings(browserDatabaseUrl()), BETTER_AUTH_URL: appUrl, RESEND_BASE_URL: mailbox.url, PUSH_TEST_ORIGIN: pushService.url, VERCEL_BLOB_API_URL: photoShop.url, NODE_ENV: "production" },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let tries = 0; !(await fetch(`${appUrl}/en`).catch(() => null))?.ok; tries++) {
    if (app.exitCode !== null || tries > 100) throw new Error("The app did not start. Run `npm run build` first.");
    await wait(200);
  }
  project.provide("appUrl", appUrl);
  return () => {
    app.kill();
    mailbox.close();
    pushService.close();
    photoShop.close();
  };
}
