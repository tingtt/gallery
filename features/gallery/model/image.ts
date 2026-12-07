import type { ImageMetadata, ImageMetadataUpdate } from "./metadata";
import { patchedTag, type TagPatch } from "./tag";

/** An image file in the gallery, described by what the file itself provides. */
export interface Image {
  filename: string;
  width?: number;
  height?: number;
}

/** An image together with the metadata the user has assigned to it. */
export interface GalleryImage extends Image {
  metadata: ImageMetadata;
}

/**
 * Gives each updated image its new metadata, keeping the order of the images
 * and every image the updates do not name.
 */
export function withUpdatedMetadata(
  images: readonly GalleryImage[],
  updates: readonly ImageMetadataUpdate[]
): GalleryImage[] {
  const metadata = new Map(
    updates.map((update) => [update.filename, update.metadata])
  );
  return images.map((image) => {
    const updated = metadata.get(image.filename);
    return updated === undefined ? image : { ...image, metadata: updated };
  });
}

/** A tag in use and how many images have it. */
export interface TagSummary {
  name: string;
  imageCount: number;
}

/**
 * Every tag assigned to any of the images, in sorted order, with the number
 * of images that have it. A tag no image has does not exist.
 */
export function summarizeTags(
  images: readonly GalleryImage[]
): TagSummary[] {
  const counts = new Map<string, number>();
  for (const image of images) {
    for (const tag of Array.from(new Set(image.metadata.tags))) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts, ([name, imageCount]) => ({ name, imageCount })).sort(
    (a, b) => a.name.localeCompare(b.name)
  );
}

/** The distinct tags assigned to any of the images, in sorted order. */
export function tagsInUse(images: readonly GalleryImage[]): string[] {
  return summarizeTags(images).map((summary) => summary.name);
}

/**
 * Whether the updates a tag patch answered with are exactly the images that
 * have the patched tag here. Otherwise the images are out of date: the server
 * held the tag on other images than these show.
 */
export function accountsForTagPatch(
  images: readonly GalleryImage[],
  patch: TagPatch,
  updates: readonly ImageMetadataUpdate[]
): boolean {
  const tag = patchedTag(patch);
  const updated = new Set(updates.map((update) => update.filename));
  const tagged = images.filter((image) => image.metadata.tags.includes(tag));
  return (
    updated.size == tagged.length &&
    tagged.every((image) => updated.has(image.filename))
  );
}
