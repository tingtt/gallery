import { describe, expect, test } from "bun:test";
import { NO_FILTER, type GalleryFilter } from "../model/filter";
import { withTagPatch } from "../model/filter";
import {
  replaceFilter,
  requestFilter,
  standingRequest,
  type BrowsingLocation,
  type FilterRequest,
} from "./filter-request";

const at = (pathname: string, filter: GalleryFilter): BrowsingLocation => ({
  pathname,
  filter,
});
const withTags = (...tags: string[]): GalleryFilter => ({ ...NO_FILTER, tags });

const toggleTag = (tag: string) => (f: GalleryFilter) => ({
  ...f,
  tags: f.tags.includes(tag) ? f.tags.filter((t) => t != tag) : [...f.tags, tag],
});
const removeTag = (tag: string) => (f: GalleryFilter) => ({
  ...f,
  tags: f.tags.filter((t) => t != tag),
});
const favoriteOnly = (f: GalleryFilter) => ({ ...f, favoriteOnly: true });

/**
 * Plays the provider: each step either requests a change at the URL shown, or
 * lets the URL show another location; a location the request no longer
 * stands at drops it, as the provider does in the render that shows it.
 */
function browse(
  start: BrowsingLocation,
  steps: (
    | { update: (f: GalleryFilter) => GalleryFilter }
    | { url: BrowsingLocation }
  )[]
): { location: BrowsingLocation; request?: FilterRequest } {
  let location = start;
  let request: FilterRequest | undefined;
  for (const step of steps) {
    if ("update" in step) {
      request = requestFilter(request, location, step.update);
    } else {
      location = step.url;
    }
    request = standingRequest(request, location);
  }
  return { location, request };
}

describe("requestFilter", () => {
  test("changes made before the URL shows the earlier ones build on them", () => {
    const { request } = browse(at("/", NO_FILTER), [
      { update: toggleTag("a") },
      { update: toggleTag("b") },
      { update: favoriteOnly },
    ]);
    expect(request?.filter).toEqual({ ...withTags("a", "b"), favoriteOnly: true });
  });

  test("the request stands while the URL shows a filter on its way", () => {
    const { request } = browse(at("/", NO_FILTER), [
      { update: toggleTag("a") },
      { update: toggleTag("b") },
      // The first replacement is reflected before the second.
      { url: at("/", withTags("a")) },
      { update: toggleTag("c") },
    ]);
    expect(request?.filter).toEqual(withTags("a", "b", "c"));
  });

  test("the request is over once the URL shows the filter requested last", () => {
    const { request } = browse(at("/", NO_FILTER), [
      { update: toggleTag("a") },
      { update: toggleTag("b") },
      { url: at("/", withTags("a", "b")) },
    ]);
    expect(request).toBeUndefined();
  });

  test("a request undone before reaching the URL is over at once", () => {
    const { request } = browse(at("/", NO_FILTER), [
      { update: toggleTag("a") },
      { update: toggleTag("a") },
    ]);
    expect(request).toBeUndefined();
  });

  test("removing the same tag repeatedly leaves it out", () => {
    const { request } = browse(at("/", withTags("a", "b")), [
      { update: removeTag("a") },
      { update: removeTag("a") },
    ]);
    expect(request?.filter).toEqual(withTags("b"));
  });

  test("toggling the same tag repeatedly selects it again", () => {
    const { request } = browse(at("/", withTags("a", "b")), [
      { update: toggleTag("a") },
      { update: toggleTag("a") },
    ]);
    expect(request?.filter.tags).toContain("a");
  });
});

describe("standingRequest", () => {
  test("leaving the page drops the request", () => {
    const { request } = browse(at("/", NO_FILTER), [
      { update: toggleTag("a") },
      // A link pushed before the replacement was reflected.
      { url: at("/view/x.png", NO_FILTER) },
    ]);
    expect(request).toBeUndefined();
  });

  test("returning to the URL the request started from does not revive it", () => {
    const { request } = browse(at("/", NO_FILTER), [
      { update: toggleTag("a") },
      { url: at("/view/x.png", NO_FILTER) },
      { url: at("/", NO_FILTER) },
      { update: toggleTag("b") },
    ]);
    expect(request?.filter).toEqual(withTags("b"));
  });

  test("a filter off the way on the same page drops the request", () => {
    const { request } = browse(at("/", NO_FILTER), [
      { update: toggleTag("a") },
      { url: at("/", withTags("z")) },
    ]);
    expect(request).toBeUndefined();
  });

  test("the request does not stand on another page", () => {
    const request = requestFilter(undefined, at("/", NO_FILTER), toggleTag("a"));
    expect(standingRequest(request, at("/view/x.png", NO_FILTER))).toBeUndefined();
    expect(standingRequest(request, at("/", NO_FILTER))).toBe(request);
  });
});

describe("replaceFilter", () => {
  const rename = (from: string, to: string) => (f: GalleryFilter) =>
    withTagPatch(f, { operation: "rename", from, to });

  test("replaces the URL with the filter after the update, on the same path", () => {
    const filter = { ...withTags("Nature", "Landscape"), favoriteOnly: true };
    const replacement = replaceFilter(undefined, at("/", filter), rename("Nature", "Scenery"));
    expect(replacement?.href).toBe("/?favorite=true&tag=Scenery&tag=Landscape");
    expect(replacement?.request.filter).toEqual({
      ...withTags("Scenery", "Landscape"),
      favoriteOnly: true,
    });
  });

  test("replaces nothing when the filter stays as it is", () => {
    expect(
      replaceFilter(undefined, at("/", withTags("Landscape")), rename("Nature", "Scenery"))
    ).toBeUndefined();
  });

  test("builds on a filter requested meanwhile, not on the URL it started from", () => {
    // The tag was added to the filter while the rename was running.
    const pending = requestFilter(undefined, at("/", NO_FILTER), toggleTag("Nature"));
    const replacement = replaceFilter(pending, at("/", NO_FILTER), rename("Nature", "Scenery"));
    expect(replacement?.request.filter).toEqual(withTags("Scenery"));
    expect(replacement?.href).toBe("/?tag=Scenery");
  });

  test("works on the page browsed when it is applied", () => {
    // Browsing moved to an image page while the rename was running.
    const started = requestFilter(undefined, at("/", NO_FILTER), toggleTag("Nature"));
    const replacement = replaceFilter(
      started,
      at("/view/x.png", withTags("Nature")),
      rename("Nature", "Scenery")
    );
    expect(replacement?.href).toBe("/view/x.png?tag=Scenery");
  });

  test("replaces nothing when the change requested meanwhile already shows it", () => {
    const pending = requestFilter(undefined, at("/", withTags("Nature")), removeTag("Nature"));
    expect(
      replaceFilter(pending, at("/", withTags("Nature")), (f) =>
        withTagPatch(f, { operation: "delete", tag: "Nature" })
      )
    ).toBeUndefined();
  });

  test("leaves the path alone when no condition remains", () => {
    const replacement = replaceFilter(undefined, at("/", withTags("Nature")), (f) =>
      withTagPatch(f, { operation: "delete", tag: "Nature" })
    );
    expect(replacement?.href).toBe("/");
  });
});
