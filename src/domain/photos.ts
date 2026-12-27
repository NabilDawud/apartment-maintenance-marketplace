/** The most photos of one problem. */
export const MAX_PHOTOS = 3;

/** The longer side of a saved photo, in pixels. Enough to see where the water comes from. */
export const PHOTO_EDGE = 1600;

/** The most bytes of one photo on its way to the server. Three of them fit into one request, see next.config.ts. */
export const MAX_PHOTO_BYTES = 1_300_000;

/** The most photos one person can add in 24 hours, so that nobody can use everything up. */
export const PHOTOS_A_DAY = 15;

/**
 * The app stops taking photos shortly before the free limits of Vercel Blob: 1 GB, and 2,000 uploads a month.
 * Beyond them, all photos would be out of reach for 30 days. See docs/online.md.
 */
export const STORE_BYTES = 900_000_000;
export const UPLOADS_A_MONTH = 1_800;
