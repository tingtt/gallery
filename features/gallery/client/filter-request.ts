import type { GalleryFilter } from "../model/filter";
import { serializeFilter } from "./filter-url";

/** Where the gallery is browsed: the path and the filter of the URL. */
export interface BrowsingLocation {
  pathname: string;
  filter: GalleryFilter;
}

/**
 * Filter changes requested on one page by replacing its URL and not reflected
 * by the URL yet.
 *
 * The URL replacements may be reflected one by one or only the last; the
 * request stands while the URL is on its way, i.e. shows the filter it started
 * from or one requested before the last, on the same path. Any other URL
 * means it was reflected, or that browsing moved on without it.
 */
export interface FilterRequest {
  readonly pathname: string;
  /** The filters (serialized) the URL may show while on its way. */
  readonly onTheWay: readonly string[];
  /** The filter requested last, which the URL is to show. */
  readonly filter: GalleryFilter;
}

/**
 * The request after the filter is requested at `location`: `update` builds on
 * the filter requested last when the request still stands there, otherwise on
 * the filter of the URL.
 */
export function requestFilter(
  request: FilterRequest | undefined,
  location: BrowsingLocation,
  update: (filter: GalleryFilter) => GalleryFilter
): FilterRequest {
  const standing = standingRequest(request, location);
  if (standing === undefined) {
    return {
      pathname: location.pathname,
      onTheWay: [serializeFilter(location.filter)],
      filter: update(location.filter),
    };
  }
  return {
    pathname: location.pathname,
    onTheWay: [...standing.onTheWay, serializeFilter(standing.filter)],
    filter: update(standing.filter),
  };
}

/**
 * How to apply `update` at `location` (see `requestFilter`): the request and
 * the URL to replace the current one with, on the same path. `undefined`
 * when the filter requested last, or else the filter of the URL, stays as it
 * is, so that nothing needs replacing.
 */
export function replaceFilter(
  request: FilterRequest | undefined,
  location: BrowsingLocation,
  update: (filter: GalleryFilter) => GalleryFilter
): { request: FilterRequest; href: string } | undefined {
  const current = standingRequest(request, location) ?? location;
  const next = requestFilter(request, location, update);
  const query = serializeFilter(next.filter);
  if (query == serializeFilter(current.filter)) {
    return undefined;
  }
  return {
    request: next,
    href: query == "" ? location.pathname : `${location.pathname}?${query}`,
  };
}

/** The request if it still stands at `location`, otherwise `undefined`. */
export function standingRequest(
  request: FilterRequest | undefined,
  location: BrowsingLocation
): FilterRequest | undefined {
  if (request === undefined || request.pathname != location.pathname) {
    return undefined;
  }
  const shown = serializeFilter(location.filter);
  return shown != serializeFilter(request.filter) &&
    request.onTheWay.includes(shown)
    ? request
    : undefined;
}
