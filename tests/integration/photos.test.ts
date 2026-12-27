import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { MAX_PHOTOS, PHOTO_EDGE, PHOTOS_A_DAY, STORE_BYTES, UPLOADS_A_MONTH } from "@/domain/photos";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { getPicture } from "@/server/photo-store";
import { photosOf, pictureFor } from "@/server/queries/photos";
import { requestDetails } from "@/server/queries/requests";
import { tenderDetails } from "@/server/queries/tenders";
import { addPhotos, cleanUpPhotos, photoStoreState, removePhoto, takePhotoDown, withPhotos } from "@/server/services/photos";
import { cancelRequest, createRequest, reportAsOwner } from "@/server/services/requests";
import { awardOffer, changeTender, closeTender, openTender } from "@/server/services/tenders";
import { giveBackJob } from "@/server/services/work";
import { submitProfile } from "@/server/services/workers";
import { openPhotoShop } from "./photo-shop";
import { days, home, joinUnit, person, refused, repair, told, trade, worker } from "./world";

let shop: Awaited<ReturnType<typeof openPhotoShop>>;
beforeAll(async () => {
  shop = await openPhotoShop();
  vi.stubEnv("VERCEL_BLOB_API_URL", shop.url);
});
beforeEach(() => void (shop.isClosed = false));
afterAll(() => {
  vi.unstubAllEnvs();
  shop.close();
});

/** What a phone makes: a picture that knows where it was taken, and that has to be turned. */
async function picture({ width = 60, height = 40, color = "#1b6ca8" } = {}) {
  const data = await sharp({ create: { width, height, channels: 3, background: color } })
    .withExif({ IFD0: { Make: "Phone of Samira" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "31/1 30/1 0/1" } })
    .jpeg()
    .toBuffer();
  return new File([new Uint8Array(data)], "IMG_1234.jpg", { type: "image/jpeg" });
}

const pathOf = (id: string) => `photos/${id}.jpg`;
const idsOf = async (viewer: Viewer, requestId: string) => (await photosOf(viewer, requestId)).map(({ id }) => id);
const opens = async (viewer: Viewer, photoId: string) => (await pictureFor(viewer, photoId)) !== null;

async function withTwo(stage: Parameters<typeof repair>[0] = "reported") {
  const world = await repair("reported");
  await addPhotos(world.tenant, world.request.id, [await picture(), await picture({ color: "#a81b1b" })]);
  const [first, second] = await idsOf(world.tenant, world.request.id);
  const ask = (photoIds: string[], workerIds = [world.plumber.id]) =>
    openTender(world.owner, { requestId: world.request.id, mode: "INVITED", workerIds, title: "Leak", brief: "Kitchen", deadline: days(3), photoIds });
  if (stage === "offers") await ask([first]);
  const tenderId = async () => (await db.procurement.findFirstOrThrow({ where: { requestId: world.request.id }, orderBy: { roundNumber: "desc" } })).id;
  return { ...world, first, second, ask, tenderId };
}

describe("adding photos", () => {
  test("with a report: they are saved as new pictures, without what the camera hid in them", async () => {
    const { tenant, owner, tenancy } = await home();
    const { id: categoryId } = await trade();
    const files = [await picture({ width: 3000, height: 1500 }), await picture()];
    const problem = { tenancyId: tenancy.id, categoryId, title: "Leak", description: "Water", urgency: "NORMAL" } as const;
    const request = await withPhotos(tenant, files, (photoIds) => createRequest(tenant, problem, photoIds));
    const photos = await photosOf(owner, request.id);
    expect(photos.map(({ width, height }) => [width, height])).toEqual([[PHOTO_EDGE, PHOTO_EDGE / 2], [60, 40]]);
    const saved = shop.pictures.get(pathOf(photos[0].id))!;
    expect((await sharp(Buffer.from(await files[0].arrayBuffer())).metadata()).exif).toBeDefined();
    const about = await sharp(saved).metadata();
    expect(about).toMatchObject({ format: "jpeg", width: PHOTO_EDGE });
    for (const hidden of ["exif", "xmp", "iptc"] as const) expect(about[hidden]).toBeUndefined();
    expect(saved.includes("Samira")).toBe(false);
    expect(Buffer.from((await getPicture((await pictureFor(owner, photos[0].id))!))!).equals(saved)).toBe(true);
    // The address in the store is for the app alone.
    expect(JSON.stringify([await requestDetails(tenant, request.id), await requestDetails(owner, request.id)])).not.toContain(shop.url);
  });

  test("a picture that lies on its side is turned", async () => {
    const { tenant, request } = await repair("reported");
    const turned = await sharp(Buffer.from(await (await picture()).arrayBuffer())).withMetadata({ orientation: 6 }).toBuffer();
    await addPhotos(tenant, request.id, [new File([new Uint8Array(turned)], "x.jpg")]);
    expect(await photosOf(tenant, request.id)).toMatchObject([{ width: 40, height: 60 }]);
  });

  test("an owner can add them to a report of their own", async () => {
    const { owner, building } = await home();
    const { id: categoryId } = await trade();
    const request = await withPhotos(owner, [await picture()], (ids) => reportAsOwner(owner, { place: { buildingId: building.id }, categoryId, title: "Lift", description: "Stuck", urgency: "NORMAL" }, ids));
    expect(await photosOf(owner, request.id)).toHaveLength(1);
  });

  test("what is not a picture is refused, and nothing is stored", async () => {
    const { tenant, request } = await repair("reported");
    const before = shop.pictures.size;
    const real = Buffer.from(await (await picture()).arrayBuffer());
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///etc/passwd"/></svg>';
    const png = await sharp({ create: { width: 5, height: 5, channels: 3, background: "red" } }).png().toBuffer();
    for (const data of [svg, "hello", new Uint8Array(png), new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]), new Uint8Array(Buffer.concat([real, Buffer.alloc(1_300_000)]))]) {
      await refused(addPhotos(tenant, request.id, [new File([data], "photo.jpg", { type: "image/jpeg" })]), "PHOTO_UNREADABLE", "photos");
    }
    await refused(addPhotos(tenant, request.id, []), "REQUIRED", "photos");
    expect(shop.pictures.size).toBe(before);
    expect(await photosOf(tenant, request.id)).toEqual([]);
  });

  test("a report that can't be saved leaves no picture behind", async () => {
    const { tenant, tenancy } = await home();
    const before = shop.pictures.size;
    const wrong = { tenancyId: tenancy.id, categoryId: "nothing", title: "Leak", description: "Water", urgency: "NORMAL" } as const;
    await refused(withPhotos(tenant, [await picture()], (ids) => createRequest(tenant, wrong, ids)), "INVALID_CHOICE", "categoryId");
    expect(shop.pictures.size).toBe(before);
    expect(await db.photo.findMany({ where: { addedById: tenant.id } })).toMatchObject([{ requestId: null, url: null, removedAt: expect.any(Date) }]);
  });

  test("only by whoever reported the problem, and only until workers are asked", async () => {
    const { owner, tenant, plumber, request, first, ask } = await withTwo();
    const neighbour = await person("TENANT");
    await refused(addPhotos(owner, request.id, [await picture()]), "NOT_ALLOWED");
    await refused(addPhotos(neighbour, request.id, [await picture()]), "NOT_FOUND");
    await refused(addPhotos(plumber, request.id, [await picture()]), "NOT_ALLOWED");
    for (const viewer of [owner, neighbour]) await refused(removePhoto(viewer, first), "NOT_FOUND");
    await ask([first]);
    await refused(addPhotos(tenant, request.id, [await picture()]), "REQUEST_CHANGED");
    await refused(removePhoto(tenant, first), "REQUEST_CHANGED");
    expect((await requestDetails(tenant, request.id))?.can.changePhotos).toBe(false);
  });

  test("at most three, also when two windows add some at the same moment", async () => {
    const { tenant, request } = await repair("reported");
    const four = await Promise.all([1, 2, 3, 4].map(() => picture()));
    await refused(addPhotos(tenant, request.id, four), "TOO_MANY_PHOTOS", "photos");
    const results = await Promise.allSettled([addPhotos(tenant, request.id, four.slice(0, 2)), addPhotos(tenant, request.id, four.slice(2))]);
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    const ids = await idsOf(tenant, request.id);
    expect(ids).toHaveLength(2);
    expect(MAX_PHOTOS).toBe(3);
    await removePhoto(tenant, ids[0]);
    expect(shop.pictures.has(pathOf(ids[0]))).toBe(false);
    expect(await opens(tenant, ids[0])).toBe(false);
    expect(await idsOf(tenant, request.id)).toEqual([ids[1]]);
  });
});

describe("who sees the photos", () => {
  test("before workers are asked: the tenant, the owner and administrators, and nobody else", async () => {
    const { owner, tenant, plumber, first, second, request, unit } = await withTwo();
    const next = await person("TENANT");
    await joinUnit(owner, next, unit);
    for (const viewer of [owner, tenant, await person("SUPER_ADMIN")]) expect([await opens(viewer, first), await opens(viewer, second)]).toEqual([true, true]);
    for (const viewer of [next, plumber, await person("OWNER"), await person("TENANT")]) {
      expect(await opens(viewer, first)).toBe(false);
      expect(await photosOf(viewer, request.id, true)).toEqual([]);
    }
  });

  test("workers who can send an offer see those the owner chose, only while the offers are open", async () => {
    const { owner, plumber, category, first, second, tenderId, ask, request } = await withTwo("offers");
    const outsider = await worker(category.id, "Not asked");
    const seen = async (viewer: Viewer) => [await opens(viewer, first), await opens(viewer, second)];
    expect(await seen(plumber)).toEqual([true, false]);
    expect((await tenderDetails(plumber, await tenderId()))?.photos.map(({ id }) => id)).toEqual([first]);
    expect(await seen(outsider)).toEqual([false, false]);
    await changeTender(owner, await tenderId(), { workerIds: [], openToAll: true, deadline: null });
    expect(await seen(outsider)).toEqual([true, false]);

    const { areaId } = await db.workerServiceArea.findFirstOrThrow({ where: { workerId: outsider.id } });
    await submitProfile(outsider, { bio: "Now also heating", yearsOfExperience: 10, categoryIds: [category.id], areaIds: [areaId] });
    expect(await seen(outsider)).toEqual([false, false]);

    await closeTender(owner, await tenderId());
    expect(await seen(plumber)).toEqual([false, false]);
    expect((await tenderDetails(plumber, await tenderId()))?.photos).toEqual([]);
    await ask([second]);
    expect(await seen(plumber)).toEqual([false, true]);
    expect((await photosOf(owner, request.id)).map(({ forWorkers }) => forWorkers)).toEqual([false, true]);
  });

  test("the chosen worker sees all of them, until they give the job back. The others see none any more", async () => {
    const world = await repair("offered");
    const { owner, plumber, category, request, offerId, tenderId } = world;
    const second = await worker(category.id, "Second");
    await changeTender(owner, tenderId, { workerIds: [second.id], openToAll: false, deadline: null });
    const [photo] = await db.photo.createManyAndReturn({ data: [{ requestId: request.id, addedById: world.tenant.id, url: "x", bytes: 1, width: 1, height: 1, forWorkers: false }] });
    expect(await opens(plumber, photo.id)).toBe(false);
    await awardOffer(owner, offerId, 1);
    expect(await opens(plumber, photo.id)).toBe(true);
    expect((await requestDetails(plumber, request.id))?.photos).toHaveLength(1);
    await db.photo.update({ where: { id: photo.id }, data: { forWorkers: true } });
    expect(await opens(second, photo.id)).toBe(false);
    await giveBackJob(plumber, request.id, "I am ill");
    expect(await opens(plumber, photo.id)).toBe(false);
  });

  test("a photo that came while the owner was writing stays hidden from workers", async () => {
    const { plumber, tenant, request, first, second, ask } = await withTwo();
    await addPhotos(tenant, request.id, [await picture()]);
    await ask([first, second]);
    const [, , third] = await idsOf(tenant, request.id);
    expect(await opens(plumber, second)).toBe(true);
    expect(await opens(plumber, third)).toBe(false);
  });
});

describe("removing photos", () => {
  test("an administrator removes one for everybody, and whoever added it reads why", async () => {
    const { tenant, owner, request, first, second } = await withTwo("offers");
    const boss = await person("SUPER_ADMIN");
    for (const viewer of [owner, tenant]) await refused(takePhotoDown(viewer, first, "Because"), "NOT_ALLOWED");
    await takePhotoDown(boss, first, "It shows a person");
    expect(shop.pictures.has(pathOf(first))).toBe(false);
    for (const viewer of [boss, owner, tenant]) expect(await idsOf(viewer, request.id)).toEqual([second]);
    expect((await told(tenant)).at(-1)).toBe("photoRemoved");
    expect(await told(owner)).not.toContain("photoRemoved");
    await refused(takePhotoDown(boss, first, "Again"), "ALREADY_DECIDED");
  });

  test("a year after the end of a request, and never while it is open", async () => {
    const old = await withTwo();
    const recent = await withTwo();
    const open = await withTwo();
    for (const { tenant, request } of [old, recent]) await cancelRequest(tenant, request.id, null);
    await db.maintenanceRequest.updateMany({ where: { id: { in: [old.request.id, open.request.id] } }, data: { updatedAt: days(-366) } });
    await cleanUpPhotos();
    expect(await idsOf(old.tenant, old.request.id)).toEqual([]);
    expect(shop.pictures.has(pathOf(old.first))).toBe(false);
    for (const { tenant, request } of [recent, open]) expect(await idsOf(tenant, request.id)).toHaveLength(2);
  });

  test("what the store could not delete is hidden at once and deleted later. So is what no report was saved for", async () => {
    const { tenant, first } = await withTwo();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    shop.isClosed = true;
    await removePhoto(tenant, first);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("Photos were not deleted"));
    log.mockRestore();
    expect(await opens(tenant, first)).toBe(false);
    expect(shop.pictures.has(pathOf(first))).toBe(true);
    shop.isClosed = false;
    const [lost, fresh] = await db.photo.createManyAndReturn({ data: [days(-1), new Date()].map((createdAt) => ({ addedById: tenant.id, url: "x", bytes: 1, width: 1, height: 1, createdAt })) });
    await cleanUpPhotos();
    expect(shop.pictures.has(pathOf(first))).toBe(false);
    expect((await db.photo.findUniqueOrThrow({ where: { id: lost.id } })).removedAt).not.toBeNull();
    expect((await db.photo.findUniqueOrThrow({ where: { id: fresh.id } })).removedAt).toBeNull();
  });
});

describe("limits", () => {
  // Nothing of this may stay: it would count for every later test on this database.
  afterEach(() => db.photo.deleteMany({ where: { url: "x" } }));
  const rows = (viewer: Viewer, count: number, createdAt: Date, bytes = 1) => db.photo.createMany({ data: Array.from({ length: count }, () => ({ addedById: viewer.id, url: "x", bytes, width: 1, height: 1, createdAt })) });

  test("a person can add some every day, also counting those they removed", async () => {
    const { tenant, request } = await repair("reported");
    await rows(tenant, PHOTOS_A_DAY, days(-2));
    await rows(tenant, PHOTOS_A_DAY - 1, new Date());
    await db.photo.updateMany({ where: { addedById: tenant.id }, data: { removedAt: new Date(), url: null } });
    await refused(addPhotos(tenant, request.id, [await picture(), await picture()]), "PHOTOS_TODAY", "photos");
    await addPhotos(tenant, request.id, [await picture()]);
  });

  test("the app stops before the free limits of the store, and a report without photos still goes through", async () => {
    const { tenant, tenancy } = await home();
    const { id: categoryId } = await trade();
    const problem = { tenancyId: tenancy.id, categoryId, title: "Leak", description: "Water", urgency: "NORMAL" } as const;
    const helper = await person("TENANT");
    const report = async (files: File[]) => withPhotos(tenant, files, (ids) => createRequest(tenant, problem, ids));
    expect(await photoStoreState()).toBe("open");

    await rows(helper, 1, days(-100), STORE_BYTES - 100);
    expect(await photoStoreState()).toBe("full");
    await refused(report([await picture()]), "PHOTOS_UNAVAILABLE", "photos");
    await report([]);
    await db.photo.deleteMany({ where: { addedById: helper.id } });

    await rows(helper, UPLOADS_A_MONTH, days(-20));
    expect(await photoStoreState()).toBe("full");
    await db.photo.updateMany({ where: { addedById: helper.id }, data: { createdAt: days(-32) } });
    expect(await photoStoreState()).toBe("open");
    await db.photo.deleteMany({ where: { addedById: helper.id } });
  });

  test("when the store refuses, the person reads it beside the photos", async () => {
    const { tenant, request } = await repair("reported");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    shop.isClosed = true;
    await refused(addPhotos(tenant, request.id, [await picture()]), "PHOTOS_UNAVAILABLE", "photos");
    log.mockRestore();
    expect(await photosOf(tenant, request.id)).toEqual([]);
  });

  test("without a store, the app does not offer photos", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    const { tenant, request } = await repair("reported");
    expect(await photoStoreState()).toBe("none");
    await refused(addPhotos(tenant, request.id, [await picture()]), "PHOTOS_UNAVAILABLE", "photos");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", (await import("./photo-shop")).photoKey);
  });
});
