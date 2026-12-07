"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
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
   * with `update` applied to the latest filter requested, so that a change
   * made before an earlier one reaches the URL builds on it.
   */
  updateFilter(update: (filter: GalleryFilter) => GalleryFilter): void;

  /** The matching images nearest before and after the named image. */
  getAdjacentImages(filename: string): AdjacentImages;
  /**
   * The image the list returns to from the named image: the image itself if
   * it matches, otherwise the nearest matching image (the earlier on a tie).
   */
  getReturnImage(filename: string): GalleryImage | undefined;

  /** The list browsed with the filter, scrolled to `anchor`. */
  galleryHref(anchor?: string): string;
  /** The detail page of the image, browsed with the filter. */
  imageHref(filename: string): string;
}

const GalleryBrowsingContext =
  createContext<GalleryBrowsingContextValue | null>(null);

/**
 * Derives browsing from the URL and the images of `GalleryDataProvider`; it
 * owns neither. The only thing kept is a filter requested and not reflected
 * by the URL yet.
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

  // The filter last requested by `updateFilter` while the URL does not show
  // it yet. Dropped once the URL shows it, or when the URL moves elsewhere
  // through the browser history.
  const requested = useRef<{ pathname: string; filter: GalleryFilter }>();
  useEffect(() => {
    const pending = requested.current;
    if (
      pending !== undefined &&
      url.serializeFilter(pending.filter) == url.serializeFilter(filter)
    ) {
      requested.current = undefined;
    }
  }, [filter]);
  useEffect(() => {
    const forget = () => {
      requested.current = undefined;
    };
    window.addEventListener("popstate", forget);
    return () => window.removeEventListener("popstate", forget);
  }, []);

  const value = useMemo((): GalleryBrowsingContextValue => {
    const all = images ?? [];
    return {
      filter,
      filteredImages,
      updateFilter: (update) => {
        const pending = requested.current;
        const latest =
          pending !== undefined && pending.pathname == pathname
            ? pending.filter
            : filter;
        const next = update(latest);
        requested.current = { pathname, filter: next };
        const nextQuery = url.serializeFilter(next);
        router.replace(nextQuery == "" ? pathname : `${pathname}?${nextQuery}`, {
          scroll: false,
        });
      },
      getAdjacentImages: (filename) =>
        findAdjacentImages(all, filter, filename),
      getReturnImage: (filename) => findReturnImage(all, filter, filename),
      galleryHref: (anchor) => url.galleryHref(filter, anchor),
      imageHref: (filename) => url.imageHref(filter, filename),
    };
  }, [images, filter, filteredImages, pathname, router]);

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
