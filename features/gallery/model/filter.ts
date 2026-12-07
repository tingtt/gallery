import type { GalleryImage } from "./image";

/** How the named tags of a filter combine. */
export type TagMatch = "and" | "or";

/**
 * Which images of the gallery are browsed.
 *
 * The favorite condition and the tag condition both have to hold. The tag
 * condition holds for an image that satisfies the named tags (all of them, or
 * any of them, by `tagMatch`) or, when `includeUntagged`, has no tag at all.
 * Without named tags and without `includeUntagged` it holds for every image.
 * Tags are compared case-sensitively.
 */
export interface GalleryFilter {
  favoriteOnly: boolean;
  tags: readonly string[];
  tagMatch: TagMatch;
  includeUntagged: boolean;
}

/** The filter that every image matches. */
export const NO_FILTER: GalleryFilter = Object.freeze({
  favoriteOnly: false,
  tags: Object.freeze([]),
  tagMatch: "and",
  includeUntagged: false,
});

/** Whether the filter restricts the images in any way. */
export function isFiltering(filter: GalleryFilter): boolean {
  return filter.favoriteOnly || filter.tags.length > 0 || filter.includeUntagged;
}

export function matchesFilter(
  image: GalleryImage,
  filter: GalleryFilter
): boolean {
  const { favorite, tags } = image.metadata;
  if (filter.favoriteOnly && !favorite) {
    return false;
  }
  if (filter.tags.length == 0 && !filter.includeUntagged) {
    return true;
  }
  const matchesNamedTags =
    filter.tags.length > 0 &&
    (filter.tagMatch == "and"
      ? filter.tags.every((tag) => tags.includes(tag))
      : filter.tags.some((tag) => tags.includes(tag)));
  return matchesNamedTags || (filter.includeUntagged && tags.length == 0);
}

/** The images that match the filter, in their order. */
export function filterImages(
  images: readonly GalleryImage[],
  filter: GalleryFilter
): GalleryImage[] {
  return images.filter((image) => matchesFilter(image, filter));
}

/**
 * The matching images nearest before and after the named image in the order
 * of all images. The named image itself need not match.
 */
export interface AdjacentImages {
  prev?: GalleryImage;
  next?: GalleryImage;
}

/**
 * Finds the adjacent matching images of the named image; finds none when the
 * image is not among `images`.
 */
export function findAdjacentImages(
  images: readonly GalleryImage[],
  filter: GalleryFilter,
  filename: string
): AdjacentImages {
  const index = images.findIndex((image) => image.filename == filename);
  if (index == -1) {
    return {};
  }
  const prev = images
    .slice(0, index)
    .findLast((image) => matchesFilter(image, filter));
  const next = images
    .slice(index + 1)
    .find((image) => matchesFilter(image, filter));
  return { prev, next };
}

/**
 * The image the list returns to when leaving the named image: the image
 * itself when it matches, otherwise the nearest matching image in the order
 * of all images, the earlier one when both are as near. `undefined` when no
 * image matches or the named image is not among `images`.
 */
export function findReturnImage(
  images: readonly GalleryImage[],
  filter: GalleryFilter,
  filename: string
): GalleryImage | undefined {
  const index = images.findIndex((image) => image.filename == filename);
  if (index == -1) {
    return undefined;
  }
  if (matchesFilter(images[index], filter)) {
    return images[index];
  }
  const { prev, next } = findAdjacentImages(images, filter, filename);
  if (prev === undefined || next === undefined) {
    return prev ?? next;
  }
  const distance = (image: GalleryImage) =>
    Math.abs(images.indexOf(image) - index);
  return distance(prev) <= distance(next) ? prev : next;
}
