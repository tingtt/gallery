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

/** The tag a patch takes away from the images that have it. */
export function patchedTag(patch: TagPatch): string {
  return patch.operation === "rename" ? patch.from : patch.tag;
}

/**
 * Whether tags of an image that had the patched tag show the patch applied:
 * a rename leaves the new name in place of the old one, a delete leaves the
 * tag out.
 */
export function showsTagPatch(
  tags: readonly string[],
  patch: TagPatch
): boolean {
  if (patch.operation === "delete") {
    return !tags.includes(patch.tag);
  }
  return (
    tags.includes(patch.to) &&
    (patch.from === patch.to || !tags.includes(patch.from))
  );
}

export type TagRenameValidation =
  | { status: "rename"; to: string }
  | { status: "unchanged" }
  | { status: "invalid"; reason: string };

/**
 * Checks renaming the tag `from` to what was typed, against the tags that
 * exist. A rename onto another existing tag is invalid: tags are not merged.
 * Tags are compared case-sensitively, so changing only the case is a rename.
 */
export function validateTagRename(
  from: string,
  typed: string,
  existing: readonly string[]
): TagRenameValidation {
  const to = normalizeTag(typed);
  if (to === undefined) {
    return { status: "invalid", reason: "Tag name must not be empty" };
  }
  if (to === from) {
    return { status: "unchanged" };
  }
  if (existing.includes(to)) {
    return { status: "invalid", reason: `Tag already exists: ${to}` };
  }
  return { status: "rename", to };
}
