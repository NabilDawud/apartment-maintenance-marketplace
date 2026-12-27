import sharp from "sharp";
import { expect, inject, test } from "vitest";
import { MAX_PHOTO_BYTES, PHOTO_EDGE } from "@/domain/photos";
import en from "@/messages/en.json";
import { db } from "@/server/db";
import { home, person, repair, trade } from "../integration/world";
import { loginOf, visit } from "./visit";

type Page = Awaited<ReturnType<typeof visit>>;

/** A photo as large as a phone makes them. The noise keeps the file large too. */
async function phonePhoto(name = "IMG_1.jpg") {
  const buffer = await sharp({ create: { width: 3000, height: 2250, channels: 3, background: "#777777", noise: { type: "gaussian", mean: 128, sigma: 40 } } }).jpeg({ quality: 92 }).toBuffer();
  return { name, mimeType: "image/jpeg", buffer };
}
const smallPng = async () => ({ name: "drawing.png", mimeType: "image/png", buffer: await sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 200, g: 0, b: 0, alpha: 0.5 } } }).png().toBuffer() });

const field = (page: Page) => page.locator('input[type="file"]');
const small = (page: Page, number: number) => page.getByRole("img", { name: `Photo ${number}`, exact: true });
const opener = (page: Page, number: number) => page.getByRole("button", { name: `Open photo ${number}`, exact: true });
/** Whether the browser really got a picture, and not only a frame for it. */
const isDrawn = (page: Page, selector: string) => expect.poll(() => page.locator(selector).evaluateAll((all) => all.length > 0 && all.every((image) => (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
/** What the server answers to somebody who opens the address of a photo directly. */
const answer = async (viewer: Parameters<typeof loginOf>[0] | null, id: string, headers = {}) => {
  const cookie = viewer ? (await loginOf(viewer)).map(({ name, value }) => `${name}=${value}`).join("; ") : "";
  return fetch(`${inject("appUrl")}/api/photos/${id}`, { headers: { cookie, ...headers } });
};
const stored = async () => (await (await fetch(`${inject("photoUrl")}/pictures`)).json()) as string[];

test("a tenant sends photos with a report, and the owner opens them", async () => {
  const { tenant, owner } = await home();
  const category = await trade();
  const page = await visit(tenant, "/requests/new");
  await page.getByRole("radio", { name: category.nameEn }).last().check();
  await page.getByLabel(en.report.name).fill("Leak with photos");
  await page.getByLabel(en.report.description).fill("Water drips.");
  await field(page).setInputFiles(await phonePhoto());
  await small(page, 1).waitFor();
  // Choosing again adds to the first one.
  await field(page).setInputFiles([await smallPng(), await smallPng()]);
  await small(page, 3).waitFor();
  expect(await field(page).isVisible()).toBe(false);
  const sizes = await field(page).evaluate((input: HTMLInputElement) => [...input.files!].map(({ size, type }) => ({ size, type })));
  expect(sizes).toHaveLength(3);
  for (const { size, type } of sizes) expect([size <= MAX_PHOTO_BYTES, type]).toEqual([true, "image/jpeg"]);
  await page.getByRole("button", { name: "Take out photo 2" }).click();
  await small(page, 3).waitFor({ state: "detached" });
  expect(await field(page).evaluate((input) => input === document.activeElement)).toBe(true);
  await page.getByRole("button", { name: en.report.send }).click();
  await page.waitForURL(/\/requests\/(?!new)/);
  await opener(page, 2).waitFor();
  await isDrawn(page, 'img[src^="/api/photos/"]');

  const request = await db.maintenanceRequest.findFirstOrThrow({ where: { tenantId: tenant.id }, include: { photos: { orderBy: { createdAt: "asc" } } } });
  expect(request.photos).toMatchObject([{ width: PHOTO_EDGE, height: PHOTO_EDGE * 0.75 }, { width: 300, height: 200 }]);
  expect(await stored()).toEqual(expect.arrayContaining(request.photos.map(({ id }) => `photos/${id}.jpg`)));

  const reading = await visit(owner, `/requests/${request.id}`);
  await opener(reading, 1).click();
  await reading.getByRole("dialog", { name: "Photo 1" }).getByRole("img", { name: "Photo 1" }).waitFor();
  await isDrawn(reading, "dialog[open] img");
  await reading.getByRole("dialog").getByRole("button", { name: en.ui.close }).click();
  await reading.getByRole("dialog").waitFor({ state: "hidden" });
});

test("a report that is sent while the photos are still being prepared has them", async () => {
  const { tenant } = await home();
  const category = await trade();
  const page = await visit(tenant, "/requests/new");
  await page.getByRole("radio", { name: category.nameEn }).last().check();
  await page.getByLabel(en.report.name).fill("Sent at once");
  await page.getByLabel(en.report.description).fill("Water drips.");
  const photo = await phonePhoto();
  // Both in the same moment, before the browser has time for the picture.
  await field(page).evaluate((input: HTMLInputElement, data) => {
    const files = new DataTransfer();
    files.items.add(new File([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], "x.jpg", { type: "image/jpeg" }));
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.form!.requestSubmit();
  }, photo.buffer.toString("base64"));
  await page.waitForURL(/\/requests\/(?!new)/);
  await opener(page, 1).waitFor();
  expect(await db.maintenanceRequest.count({ where: { tenantId: tenant.id } })).toBe(1);
});

test("a photo that was chosen before the page was ready is there too", async () => {
  const { tenant } = await home();
  const page = await visit(tenant, "/account");
  // The scripts of the page arrive late, as on a slow connection.
  let open = () => {};
  const late = new Promise<void>((resolve) => (open = resolve));
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await late;
    await route.continue();
  });
  await page.goto(`${inject("appUrl")}/en/requests/new`, { waitUntil: "commit" });
  await field(page).setInputFiles(await smallPng());
  expect(await small(page, 1).count()).toBe(0);
  open();
  await small(page, 1).waitFor();
  expect(await field(page).evaluate((input: HTMLInputElement) => [input.files!.length, input.files![0].type])).toEqual([1, "image/jpeg"]);
});

test("a file that is no picture is refused in the form, and a fourth photo too", async () => {
  const { tenant } = await home();
  const page = await visit(tenant, "/requests/new");
  await field(page).setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from("hello") });
  await page.getByText(en.errors.PHOTO_UNREADABLE).waitFor();
  expect(await field(page).evaluate((input: HTMLInputElement) => input.files!.length)).toBe(0);
  await field(page).setInputFiles(await Promise.all([1, 2, 3, 4].map(smallPng)));
  await page.getByText("At most 3 photos fit here.").waitFor();
  await small(page, 3).waitFor();
  expect(await small(page, 4).count()).toBe(0);
});

test("the owner leaves a photo out, and the worker sees only the other one", async () => {
  const { owner, tenant, plumber, request } = await repair("reported");
  const page = await visit(tenant, `/requests/${request.id}`);
  await page.getByRole("button", { name: en.request.photosAdd }).click();
  const dialog = page.getByRole("dialog", { name: en.request.photosAdd });
  await field(page).setInputFiles([await smallPng(), await smallPng(), await smallPng()]);
  await small(page, 3).waitFor();
  await dialog.getByRole("button", { name: en.request.photosSave }).click();
  await page.getByText(en.success.photosAdded).waitFor();
  await opener(page, 3).waitFor();
  expect(await page.getByRole("button", { name: en.request.photosAdd }).count()).toBe(0);
  await page.getByRole("button", { name: "Remove photo 3" }).click();
  await page.getByRole("dialog", { name: "Remove photo 3?" }).getByRole("button", { name: "Remove photo 3" }).click();
  await page.getByText(en.success.photoRemoved).waitFor();
  await opener(page, 3).waitFor({ state: "detached" });
  const [first, second] = await db.photo.findMany({ where: { requestId: request.id, removedAt: null }, orderBy: { createdAt: "asc" } });

  const asking = await visit(owner, `/requests/${request.id}`);
  await asking.getByRole("checkbox", { name: /Plumber/ }).check();
  await asking.getByRole("checkbox", { name: "Photo 2" }).uncheck();
  await asking.getByRole("button", { name: en.tender.ask, exact: true }).click();
  await asking.getByText(en.request.photoNotForWorkers).waitFor();
  expect(await asking.getByText(en.request.photoNotForWorkers).count()).toBe(1);

  const tender = await db.procurement.findFirstOrThrow({ where: { requestId: request.id } });
  const working = await visit(plumber, `/tenders/${tender.id}`);
  await opener(working, 1).waitFor();
  await isDrawn(working, 'img[src^="/api/photos/"]');
  expect(await working.locator('img[src^="/api/photos/"]').evaluateAll((all) => all.map((image) => image.getAttribute("src")))).toEqual([`/api/photos/${first.id}`]);

  // The same rules hold for somebody who knows the address.
  expect((await answer(plumber, first.id)).status).toBe(200);
  expect((await answer(plumber, second.id)).status).toBe(404);
  expect((await answer(await person("TENANT"), first.id)).status).toBe(404);
  expect((await answer(null, first.id)).status).toBe(401);
  expect((await answer(tenant, "%00")).status).toBe(404);
  const picture = await answer(tenant, second.id);
  expect(Object.fromEntries(picture.headers)).toMatchObject({ "content-type": "image/jpeg", "cache-control": "private, no-cache", "x-content-type-options": "nosniff" });
  const etag = picture.headers.get("etag")!;
  expect((await answer(tenant, second.id, { "if-none-match": etag })).status).toBe(304);
  expect((await answer(plumber, second.id, { "if-none-match": etag })).status).toBe(404);
});

test("an administrator removes a photo with a reason, and the tenant reads it", async () => {
  const { tenant, request } = await repair("reported");
  const page = await visit(tenant, `/requests/${request.id}`);
  await page.getByRole("button", { name: en.request.photosAdd }).click();
  await field(page).setInputFiles(await smallPng());
  await small(page, 1).waitFor();
  await page.getByRole("dialog").getByRole("button", { name: en.request.photosSave }).click();
  await page.getByText(en.success.photosAdded).waitFor();
  const boss = await visit(await person("SUPER_ADMIN"), `/requests/${request.id}`);
  await boss.getByRole("button", { name: "Remove photo 1" }).click();
  const question = boss.getByRole("dialog", { name: "Remove photo 1?" });
  await question.getByLabel(en.request.reason).fill("It shows a passport");
  await question.getByRole("button", { name: "Remove photo 1" }).click();
  await boss.getByText(en.success.photoRemoved).waitFor();
  const { id } = await db.photo.findFirstOrThrow({ where: { requestId: request.id } });
  await expect.poll(stored).not.toContain(`photos/${id}.jpg`);
  const reading = await visit(tenant, "/notifications");
  await reading.getByText(en.notifications.text.photoRemoved).waitFor();
  await reading.getByText("It shows a passport").waitFor();
});
