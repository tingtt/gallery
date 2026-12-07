import type { GalleryFilter } from "../model/filter";
import { normalizeTag } from "../model/tag";

/**
 * The browsing filter as the query of a gallery URL:
 *
 * - `favorite=true`: favorites only
 * - `tag=<name>`: a named tag, repeated for each one
 * - `match=and|or`: how the named tags combine (`and` when absent or invalid)
 * - `untagged=true`: images without tags match too
 *
 * Conditions left at their default are omitted. Parsing drops empty and
 * repeated tags and treats any other value as the default; a tag that no
 * image has is kept.
 */
export function parseFilter(params: {
  get(name: string): string | null;
  getAll(name: string): string[];
}): GalleryFilter {
  const tags = new Set<string>();
  for (const value of params.getAll("tag")) {
    const tag = normalizeTag(value);
    if (tag !== undefined) {
      tags.add(tag);
    }
  }
  return {
    favoriteOnly: params.get("favorite") == "true",
    tags: Array.from(tags),
    tagMatch: params.get("match") == "or" ? "or" : "and",
    includeUntagged: params.get("untagged") == "true",
  };
}

/** The query (without `?`) that `parseFilter` reads back as the filter. */
export function serializeFilter(filter: GalleryFilter): string {
  const params = new URLSearchParams();
  if (filter.favoriteOnly) {
    params.set("favorite", "true");
  }
  for (const tag of filter.tags) {
    params.append("tag", tag);
  }
  if (filter.tagMatch != "and") {
    params.set("match", filter.tagMatch);
  }
  if (filter.includeUntagged) {
    params.set("untagged", "true");
  }
  return params.toString();
}

/** The list of the gallery browsed with the filter, scrolled to `anchor`. */
export function galleryHref(filter: GalleryFilter, anchor?: string): string {
  return (
    "/" +
    withQuery(serializeFilter(filter)) +
    (anchor === undefined ? "" : `#${encodeURIComponent(anchor)}`)
  );
}

/** The detail page of the image, browsed with the filter. */
export function imageHref(filter: GalleryFilter, filename: string): string {
  return (
    `/view/${encodeURIComponent(filename)}` +
    withQuery(serializeFilter(filter))
  );
}

/** The element id that a gallery URL fragment (with or without `#`) names. */
export function anchorOf(hash: string): string | undefined {
  const fragment = hash.startsWith("#") ? hash.slice(1) : hash;
  if (fragment == "") {
    return undefined;
  }
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

const withQuery = (query: string) => (query == "" ? "" : `?${query}`);
