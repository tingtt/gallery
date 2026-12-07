/**
 * A tag is case-sensitive text; surrounding whitespace is not part of it.
 *
 * Returns `undefined` when nothing remains to name a tag.
 */
export function normalizeTag(tag: string): string | undefined {
  const normalized = tag.trim();
  return normalized === "" ? undefined : normalized;
}

/** A change to a tag across the whole gallery. */
export type TagPatch =
  | {
      operation: "rename";
      from: string;
      to: string;
    }
  | {
      operation: "delete";
      tag: string;
    };
