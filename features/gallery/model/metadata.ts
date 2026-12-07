import { normalizeTag } from "./tag";

export interface ImageMetadata {
  tags: readonly string[];
  favorite: boolean;
}

/** Metadata of an image the user has not annotated yet. */
export const UNANNOTATED_METADATA: ImageMetadata = Object.freeze({
  tags: Object.freeze([]),
  favorite: false,
});

/**
 * A change applied to the metadata of each target image.
 *
 * Adding a tag the image already has, or removing one it does not have,
 * leaves that tag as it is.
 */
export interface MetadataChange {
  tags?: {
    add?: readonly string[];
    remove?: readonly string[];
  };
  favorite?: boolean;
}

export interface ImageMetadataUpdate {
  filename: string;
  metadata: ImageMetadata;
}

export interface MetadataUpdateResult {
  updated: ImageMetadataUpdate[];
}

export type MetadataChangeValidation =
  | { valid: true; change: MetadataChange }
  | { valid: false; reason: string };

/**
 * Normalizes the tags of a change and rejects a change that is empty or
 * ambiguous (adds and removes the same tag).
 */
export function validateMetadataChange(
  change: MetadataChange
): MetadataChangeValidation {
  const add = normalizeTags(change.tags?.add ?? []);
  const remove = normalizeTags(change.tags?.remove ?? []);
  if (add === undefined || remove === undefined) {
    return { valid: false, reason: "Tags must not be empty" };
  }
  const ambiguous = add.filter((tag) => remove.includes(tag));
  if (ambiguous.length > 0) {
    return {
      valid: false,
      reason: `Tags cannot be added and removed at once: ${ambiguous.join(", ")}`,
    };
  }
  if (add.length === 0 && remove.length === 0 && change.favorite === undefined) {
    return { valid: false, reason: "No metadata change is specified" };
  }

  const normalized: MetadataChange = {};
  if (add.length > 0 || remove.length > 0) {
    normalized.tags = {};
    if (add.length > 0) normalized.tags.add = add;
    if (remove.length > 0) normalized.tags.remove = remove;
  }
  if (change.favorite !== undefined) normalized.favorite = change.favorite;
  return { valid: true, change: normalized };
}

const normalizeTags = (tags: readonly string[]): string[] | undefined => {
  const normalized = new Set<string>();
  for (const tag of tags) {
    const t = normalizeTag(tag);
    if (t === undefined) return undefined;
    normalized.add(t);
  }
  return Array.from(normalized);
};
