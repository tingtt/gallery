"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { GalleryImage } from "@/features/gallery/model/image";
import {
  filterImages,
  findAdjacentImages,
  findReturnImage,
  type AdjacentImages,
  type GalleryFilter,
} from "@/features/gallery/model/filter";
import * as url from "../filter-url";
import {
  replaceFilter,
  standingRequest,
  type BrowsingLocation,
  type FilterRequest,
} from "../filter-request";
import { useGalleryData } from "./GalleryDataProvider";

/**
 * How the gallery is browsed: the filter given by the URL, the images it
 * selects and the URLs that keep browsing with it.
 *
 * Whether an image exists is a question for `useGalleryData`; browsing only
 * decides which of the existing images are shown and in which neighborhood.
 */
export interface GalleryBrowsingContextValue {
  /** The filter of the current URL. */
  filter: GalleryFilter;
  /**
   * The images matching the filter, in the order of all images; empty until
   * the gallery is loaded.
   */
  filteredImages: readonly GalleryImage[];

  /**
   * Replaces the filter of the current URL, without adding a history entry,
   * with `update` applied to the latest filter requested on this page, so
   * that a change made before an earlier one reaches the URL builds on it.
   * Once the URL shows anything but the way to that filter, the request is
   * over and later changes build on the URL again.
   *
   * It always works on the page browsed when it is called, not when it was
   * obtained, so it may be called after awaiting something. It changes
   * nothing when `update` leaves the filter as it is, or once browsing has
   * ended (the provider is unmounted).
   */
  updateFilter(update: (filter: GalleryFilter) => GalleryFilter): void;
  /**
   * Whether a filter requested by `updateFilter` is still on its way to the
   * URL, so that `filter` and `filteredImages` are about to change.
   */
  isFilterPending: boolean;

  /** The matching images nearest before and after the named image. */
  getAdjacentImages(filename: string): AdjacentImages;
  /**
   * The image the list returns to from the named image: the image itself if
   * it matches, otherwise the nearest matching image (the earlier on a tie).
   */
  getReturnImage(filename: string): GalleryImage | undefined;

  /**
   * The list browsed with the filter, scrolled to `anchor`. While a filter
   * requested by `updateFilter` is on its way to the URL, that filter, so
   * that leaving the page meanwhile keeps it.
   */
  galleryHref(anchor?: string): string;
  /** The detail page of the image, browsed as `galleryHref` is. */
  imageHref(filename: string): string;
}

const GalleryBrowsingContext =
  createContext<GalleryBrowsingContextValue | null>(null);

/**
 * Derives browsing from the URL and the images of `GalleryDataProvider`; it
 * owns neither. The only thing kept is a filter requested and not reflected
 * by the URL yet, which is dropped as soon as the URL does not stand for it
 * (see `FilterRequest`) or the browser history moves.
 *
 * Uses `useSearchParams`, so it must be rendered within a Suspense boundary
 * for the pages prerendered at build time.
 */
export default function GalleryBrowsingProvider({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { state } = useGalleryData();
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const filter = useMemo(
    () => url.parseFilter(new URLSearchParams(query)),
    [query]
  );
  const images = state.status == "ready" ? state.images : undefined;
  const filteredImages = useMemo(
    () => (images === undefined ? [] : filterImages(images, filter)),
    [images, filter]
  );

  const location = useMemo(() => ({ pathname, filter }), [pathname, filter]);
  const [request, setRequest] = useState<FilterRequest>();
  // Dropped in the render that shows the URL no longer standing for it, so
  // that returning to the URL it started from later does not revive it.
  const standing = standingRequest(request, location);
  if (standing !== request) {
    setRequest(standing);
  }
  // What `updateFilter` builds on, whenever it is called: the location and
  // request last committed, or nothing once browsing has ended.
  const browsing = useRef<{
    location: BrowsingLocation;
    request: FilterRequest | undefined;
  }>();
  useEffect(() => {
    browsing.current = { location, request: standing };
    return () => {
      browsing.current = undefined;
    };
  }, [location, standing]);
  const updateFilter = useCallback(
    (update: (filter: GalleryFilter) => GalleryFilter) => {
      if (browsing.current === undefined) {
        return;
      }
      const { location, request } = browsing.current;
      const replacement = replaceFilter(request, location, update);
      if (replacement === undefined) {
        return;
      }
      browsing.current = { location, request: replacement.request };
      setRequest(replacement.request);
      router.replace(replacement.href, { scroll: false });
    },
    [router]
  );

  // Back or forward may land on a URL the request would stand at; it is the
  // browser's choice, not the request's.
  useEffect(() => {
    const forget = () => {
      setRequest(undefined);
      if (browsing.current !== undefined) {
        browsing.current = { ...browsing.current, request: undefined };
      }
    };
    window.addEventListener("popstate", forget);
    return () => window.removeEventListener("popstate", forget);
  }, []);

  const value = useMemo((): GalleryBrowsingContextValue => {
    const all = images ?? [];
    const browsed = standing?.filter ?? filter;
    return {
      filter,
      filteredImages,
      updateFilter,
      isFilterPending: standing !== undefined,
      getAdjacentImages: (filename) =>
        findAdjacentImages(all, filter, filename),
      getReturnImage: (filename) => findReturnImage(all, filter, filename),
      galleryHref: (anchor) => url.galleryHref(browsed, anchor),
      imageHref: (filename) => url.imageHref(browsed, filename),
    };
  }, [images, filter, filteredImages, standing, updateFilter]);

  return (
    <GalleryBrowsingContext.Provider value={value}>
      {children}
    </GalleryBrowsingContext.Provider>
  );
}

export function useGalleryBrowsing(): GalleryBrowsingContextValue {
  const value = useContext(GalleryBrowsingContext);
  if (value == null) {
    throw new Error(
      "useGalleryBrowsing must be used within GalleryBrowsingProvider"
    );
  }
  return value;
}
