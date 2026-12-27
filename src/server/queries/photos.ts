import type { Prisma } from "@prisma/client";
import { visiblePhotos, type Viewer } from "@/server/access";
import { db } from "@/server/db";
import { isApproved } from "./workers";

export const photoSelect = { id: true, width: true, height: true, forWorkers: true } satisfies Prisma.PhotoSelect;

const inOrder = [{ createdAt: "asc" }, { id: "asc" }] satisfies Prisma.PhotoOrderByWithRelationInput[];

/** The photos of a request that this person may see, in the order they were added. `approved`: a worker who can send offers. */
export async function photosOf(viewer: Viewer, requestId: string, approved = false) {
  return db.photo.findMany({ where: { AND: [{ requestId }, visiblePhotos(viewer, approved)] }, select: photoSelect, orderBy: inOrder });
}

export type PhotoDetails = Awaited<ReturnType<typeof photosOf>>[number];

/** Where a picture is stored, when this person may see it. */
export async function pictureFor(viewer: Viewer, photoId: string) {
  const approved = viewer.role === "WORKER" && (await isApproved(viewer.id));
  return (await db.photo.findFirst({ where: { AND: [{ id: photoId }, visiblePhotos(viewer, approved)] }, select: { url: true } }))?.url ?? null;
}
