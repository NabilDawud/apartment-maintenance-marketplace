import { expect, test } from "vitest";
import en from "@/messages/en.json";
import { addComment } from "@/server/services/requests";
import { db } from "@/server/db";
import { person, repair } from "../integration/world";
import { sentence, visit } from "./visit";

test("an administrator finds a worker, suspends them, and lifts it again", async () => {
  const mark = Math.random().toString(36).slice(2, 10);
  const boss = await person("SUPER_ADMIN", "Admin");
  const { owner, plumber, request } = await repair("chosen");
  await db.user.update({ where: { id: plumber.id }, data: { name: `Sami ${mark}` } });

  const page = await visit(boss, "/dashboard");
  await page.getByRole("link", { name: en.nav.people }).first().click();
  await page.getByLabel(en.people.search).fill(mark.toUpperCase());
  await page.getByRole("button", { name: en.people.find }).click();
  await page.getByRole("link", { name: `Sami ${mark}` }).click();
  await page.getByRole("heading", { name: "Work profile: Approved" }).waitFor();
  await page.getByRole("button", { name: en.people.suspend }).click();
  const dialog = page.getByRole("dialog", { name: sentence(`Suspend Sami ${mark}?`) });
  await dialog.getByRole("button", { name: en.people.suspend }).click();
  await dialog.getByText(en.errors.REQUIRED).waitFor();
  await dialog.getByLabel(en.people.reason).fill("Three complaints");
  await dialog.getByRole("button", { name: en.people.suspend }).click();
  await page.getByText(en.success.workerSuspended).first().waitFor();
  await page.getByRole("heading", { name: "Work profile: Suspended" }).waitFor();

  // The worker reads why and keeps the job. The owner reads that they can replace the worker.
  const working = await visit(plumber, "/profile");
  await working.getByText(sentence("Three complaints")).first().waitFor();
  await working.goto(new URL(`/en/requests/${request.id}`, working.url()).href);
  await working.getByRole("button", { name: en.request.start }).waitFor();
  const owning = await visit(owner, `/requests/${request.id}`);
  await owning.getByText(sentence(`An administrator has suspended Sami ${mark}.`)).waitFor();
  await owning.getByRole("button", { name: en.request.takeBack }).waitFor();

  await page.getByRole("button", { name: en.people.reinstate }).click();
  await page.getByRole("heading", { name: "Work profile: Approved" }).waitFor();
});

test("switching an account off logs the person out, and the owner replaces the worker", async () => {
  const boss = await person("SUPER_ADMIN", "Admin");
  const { owner, plumber, request } = await repair("working");
  const working = await visit(plumber, `/requests/${request.id}`);
  await working.getByRole("button", { name: en.request.finish }).waitFor();

  const page = await visit(boss, `/people/${plumber.id}`);
  await page.getByRole("button", { name: en.people.switchOff }).click();
  const dialog = page.getByRole("dialog", { name: sentence("Switch off the account of Plumber?") });
  await dialog.getByText(en.people.switchOffText.WORKER).waitFor();
  await dialog.getByLabel(en.people.reason).fill("Asked for money outside the app");
  await dialog.getByRole("button", { name: en.people.switchOff }).click();
  await page.getByRole("heading", { name: en.people.off }).waitFor();

  await working.reload();
  await working.waitForURL(/\/en\/login/);

  const owning = await visit(owner, "/dashboard");
  await owning.getByRole("link", { name: sentence("Plumber can’t do this job any more") }).click();
  await owning.getByRole("heading", { name: sentence("Plumber can’t do this job any more") }).waitFor();
  expect(await owning.getByRole("button", { name: en.request.takeBack }).count()).toBe(1);
  await owning.getByRole("button", { name: en.request.takeBack }).click();
  const replacing = owning.getByRole("dialog");
  await replacing.getByLabel(en.request.reason).fill("Somebody else will come");
  await replacing.getByRole("button", { name: en.request.takeBack }).click();
  await owning.getByRole("heading", { name: en.steps.mine.findWorker }).waitFor();

  await page.getByRole("button", { name: en.people.switchOn }).click();
  await page.getByRole("heading", { name: en.people.on }).waitFor();
});

test("an insulting comment is hidden, and its author reads why", async () => {
  const boss = await person("SUPER_ADMIN", "Admin");
  const { owner, tenant, request } = await repair("chosen");
  await addComment(tenant, request.id, "You are all thieves", "JOB_PARTICIPANTS");

  const page = await visit(boss, `/requests/${request.id}`);
  await page.getByRole("button", { name: en.people.hideComment }).click();
  const dialog = page.getByRole("dialog", { name: en.people.hideCommentTitle });
  await dialog.getByLabel(en.people.reason).fill("Insulting");
  await dialog.getByRole("button", { name: en.people.hideComment }).click();
  await page.getByText(sentence("Hidden: Insulting")).waitFor();
  await page.getByText("You are all thieves").waitFor();

  const owning = await visit(owner, `/requests/${request.id}`);
  await owning.getByRole("heading", { name: en.request.history }).waitFor();
  expect(await owning.getByText("You are all thieves").count()).toBe(0);
  const writing = await visit(tenant, "/notifications");
  await writing.getByText(en.notifications.text.commentHidden).waitFor();
  await writing.getByText(sentence("Reason: Insulting")).waitFor();

  await page.getByRole("button", { name: en.people.showComment }).click();
  await page.getByRole("button", { name: en.people.hideComment }).waitFor();
});

test("nobody else finds the pages of administrators", async () => {
  const { owner } = await repair("reported");
  for (const path of ["/people", `/people/${owner.id}`]) {
    const page = await visit(owner, path);
    await page.getByRole("heading", { name: en.problems.notFound }).waitFor();
    await page.context().close();
  }
});
