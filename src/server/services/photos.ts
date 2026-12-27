import type { Prisma } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import { MAX_PHOTO_BYTES, MAX_PHOTOS, PHOTO_EDGE, PHOTOS_A_DAY, STORE_BYTES, UPLOADS_A_MONTH } from "@/domain/photos";
import { FINISHED } from "@/domain/request-flow";
import { assertRole, visibleRequests, type Tx, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { notify, recordDecision } from "@/server/events";
import { deletePictures, hasPhotoStore, putPicture } from "@/server/photo-store";
import { attachPhotos, requestFor } from "./requests";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** A month at Vercel can begin on any day. The last 31 days are always enough. */
const MONTH = 31 * DAY;
const YEAR = 365 * DAY;

const ago = (time: number) => new Date(Date.now() - time);

/** Whether the store can take this many more photos. Removed ones no longer need space, but were uploaded too. */
async function hasRoom(tx: Tx, photos: number, bytes: number) {
  const [used, uploads] = await Promise.all([
    tx.photo.aggregate({ where: { OR: [{ removedAt: null }, { url: { not: null } }] }, _sum: { bytes: true } }),
    tx.photo.count({ where: { createdAt: { gt: ago(MONTH) } } }),
  ]);
  return (used._sum.bytes ?? 0) + bytes <= STORE_BYTES && uploads + photos <= UPLOADS_A_MONTH;
}

async function assertRoom(tx: Tx, viewer: Viewer, photos: number, bytes = 0) {
  if (!(await hasRoom(tx, photos, bytes))) throw new DomainError("PHOTOS_UNAVAILABLE", "photos");
  const today = await tx.photo.count({ where: { addedById: viewer.id, createdAt: { gt: ago(DAY) } } });
  if (today + photos > PHOTOS_A_DAY) throw new DomainError("PHOTOS_TODAY", "photos", String(PHOTOS_A_DAY));
}

/** For forms: "none" when this installation has no store, "full" when it takes no more photos at the moment. */
export async function photoStoreState() {
  if (!hasPhotoStore()) return "none";
  return (await hasRoom(db, 1, MAX_PHOTO_BYTES)) ? "open" : "full";
}

/**
 * Opens a photo and draws it again. So nothing but a picture is saved, and what cameras hide in their files is gone,
 * above all the place where it was taken. Forms always send JPEG, whatever the person chose.
 */
async function redraw(file: File) {
  const data = Buffer.from(await file.arrayBuffer());
  const isJpeg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (!isJpeg || data.length > MAX_PHOTO_BYTES) throw new DomainError("PHOTO_UNREADABLE", "photos");
  const { default: sharp } = await import("sharp");
  try {
    const { data: picture, info } = await sharp(data, { limitInputPixels: 20_000_000 })
      .autoOrient()
      .resize(PHOTO_EDGE, PHOTO_EDGE, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    return { picture, bytes: info.size, width: info.width, height: info.height };
  } catch {
    throw new DomainError("PHOTO_UNREADABLE", "photos");
  }
}

/** Nobody sees these photos any more, and their pictures are deleted. What does not work now, `cleanUpPhotos` tries again. */
async function erase(where: Prisma.PhotoWhereInput) {
  const ids = (await db.photo.findMany({ where, select: { id: true }, take: 50 })).map(({ id }) => id);
  if (!ids.length) return;
  const all = { id: { in: ids } };
  await db.photo.updateMany({ where: { ...all, removedAt: null }, data: { removedAt: new Date() } });
  try {
    await deletePictures(ids);
    await db.photo.updateMany({ where: all, data: { url: null } });
  } catch (error) {
    console.error(`Photos were not deleted. ${error instanceof Error ? error.message : "unknown"}`);
  }
}

/**
 * Puts photos in the store, and then lets `save` attach them. When that fails, they are deleted again.
 * Each one gets its row first: so everything in the store is known, also when the server stops in between.
 */
export async function withPhotos<T>(viewer: Viewer, files: File[], save: (photoIds: string[]) => Promise<T>) {
  if (!files.length) return save([]);
  assertRole(viewer, "TENANT", "OWNER");
  if (!hasPhotoStore()) throw new DomainError("PHOTOS_UNAVAILABLE", "photos");
  if (files.length > MAX_PHOTOS) throw new DomainError("TOO_MANY_PHOTOS", "photos", String(MAX_PHOTOS));
  // Before the work with the pictures, and again below, where people wait for each other.
  await assertRoom(db, viewer, files.length);
  const pictures: Awaited<ReturnType<typeof redraw>>[] = [];
  for (const file of files) pictures.push(await redraw(file));

  const now = Date.now();
  const rows = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('photos'))::text`;
    await assertRoom(tx, viewer, pictures.length, pictures.reduce((sum, { bytes }) => sum + bytes, 0));
    // The times keep the order in which the person chose them.
    const data = pictures.map(({ bytes, width, height }, index) => ({ addedById: viewer.id, bytes, width, height, createdAt: new Date(now + index) }));
    return tx.photo.createManyAndReturn({ data, select: { id: true, createdAt: true } });
  });
  const ids = rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map(({ id }) => id);
  try {
    const stored = await Promise.allSettled(ids.map(async (id, index) => db.photo.update({ where: { id }, data: { url: await putPicture(id, pictures[index].picture) } })));
    const failed = stored.find((result) => result.status === "rejected");
    if (failed) {
      console.error(`A photo was not saved. ${failed.reason instanceof Error ? failed.reason.message : "unknown"}`);
      throw new DomainError("PHOTOS_UNAVAILABLE", "photos");
    }
    return await save(ids);
  } catch (error) {
    await erase({ id: { in: ids } });
    throw error;
  }
}

/** Whoever reported a problem can add photos until workers are asked for offers. */
export async function addPhotos(viewer: Viewer, requestId: string, files: File[]) {
  if (!files.length) throw new DomainError("REQUIRED", "photos");
  await withPhotos(viewer, files, (photoIds) =>
    db.$transaction(async (tx) => {
      const request = await requestFor(tx, viewer, requestId);
      if (request.createdById !== viewer.id) throw new DomainError("NOT_ALLOWED");
      if (request.status !== "SUBMITTED") throw new DomainError("REQUEST_CHANGED");
      const present = await tx.photo.count({ where: { requestId, removedAt: null } });
      if (present + photoIds.length > MAX_PHOTOS) throw new DomainError("TOO_MANY_PHOTOS", "photos", String(MAX_PHOTOS));
      await attachPhotos(tx, viewer, requestId, photoIds);
    }),
  );
}

/** Whoever reported the problem takes a photo back, as long as they can add some. */
export async function removePhoto(viewer: Viewer, photoId: string) {
  assertRole(viewer, "TENANT", "OWNER");
  await db.$transaction(async (tx) => {
    const photo = await tx.photo.findFirst({ where: { id: photoId, addedById: viewer.id, removedAt: null, request: visibleRequests(viewer) }, select: { requestId: true } });
    if (!photo?.requestId) throw new DomainError("NOT_FOUND");
    const request = await requestFor(tx, viewer, photo.requestId);
    if (request.status !== "SUBMITTED") throw new DomainError("REQUEST_CHANGED");
    await tx.photo.updateMany({ where: { id: photoId, removedAt: null }, data: { removedAt: new Date() } });
  });
  await erase({ id: photoId });
}

/** An administrator removes a photo for good. The person who added it reads why. */
export async function takePhotoDown(viewer: Viewer, photoId: string, reason: string) {
  assertRole(viewer, "SUPER_ADMIN");
  await db.$transaction(async (tx) => {
    const photo = await tx.photo.findUnique({ where: { id: photoId }, select: { addedById: true, request: { select: { id: true, title: true } } } });
    if (!photo?.request) throw new DomainError("NOT_FOUND");
    const { count } = await tx.photo.updateMany({ where: { id: photoId, removedAt: null }, data: { removedAt: new Date() } });
    if (!count) throw new DomainError("ALREADY_DECIDED");
    const { id } = await recordDecision(tx, viewer.id, photo.addedById, "PHOTO_REMOVED", reason);
    await notify(tx, photo.addedById, "photoRemoved", id, { requestId: photo.request.id, requestTitle: photo.request.title, reason });
  });
  await erase({ id: photoId });
}

/**
 * Deletes what nobody needs any more: photos of requests that were finished a year ago, photos whose report was never
 * saved, and pictures that could not be deleted before. Runs when somebody adds photos, so that no timer wakes the database.
 */
export async function cleanUpPhotos() {
  if (!hasPhotoStore()) return;
  try {
    await erase({
      OR: [
        { removedAt: null, request: { status: { in: FINISHED }, updatedAt: { lt: ago(YEAR) } } },
        { removedAt: null, requestId: null, createdAt: { lt: ago(HOUR) } },
        { removedAt: { not: null }, url: { not: null } },
      ],
    });
  } catch (error) {
    console.error(`Old photos were not deleted. ${error instanceof Error ? error.name : "unknown"}`);
  }
}
