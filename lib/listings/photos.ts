/**
 * A product's real photo — lib/listings/photos.ts
 * Old listings were saved with a random stock picture (picsum.photos) when the
 * vendor uploaded none, which showed as a mountain landscape (client brief
 * bug #17). Those never count as the product's photo.
 */

const PLACEHOLDER = /(^|\/\/)(picsum\.photos|placehold\.co|via\.placeholder\.com|source\.unsplash\.com)\//i;

export function isRealPhoto(url: unknown): url is string {
  return typeof url === "string" && url.trim() !== "" && !PLACEHOLDER.test(url);
}

/** The first real photo, from one or more image lists (variant first, then the product's others). */
export function firstPhoto(...lists: Array<ReadonlyArray<unknown> | null | undefined>): string | null {
  for (const list of lists) for (const u of list ?? []) {
    const s = typeof u === "string" ? u : (u as { url?: string } | null)?.url;
    if (isRealPhoto(s)) return s;
  }
  return null;
}
