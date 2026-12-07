import type { ImageMetadata, ImageMetadataUpdate } from "./metadata";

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

/** The distinct tags assigned to any of the images, in sorted order. */
export function tagsInUse(images: readonly GalleryImage[]): string[] {
  const tags = new Set(images.flatMap((image) => image.metadata.tags));
  return Array.from(tags).sort((a, b) => a.localeCompare(b));
}
