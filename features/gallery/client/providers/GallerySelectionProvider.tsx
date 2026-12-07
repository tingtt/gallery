"use client";

import { createContext, useContext, useMemo, useReducer } from "react";
import type { GalleryImage } from "@/features/gallery/model/image";
import { serializeFilter } from "../filter-url";
import { useGalleryData } from "./GalleryDataProvider";
import { useGalleryBrowsing } from "./GalleryBrowsingProvider";
import { INACTIVE_SELECTION, selectionReducer } from "./selection-reducer";

/**
 * The images selected on the list, to be edited together.
 *
 * A selection works within the images browsed when it started, in their
 * order: they stay shown while it is active, with their latest metadata, even
 * once they no longer match the filter, and no other image joins them. It
 * stops when the filter of the URL changes (e.g. by the browser history).
 */
export interface GallerySelectionContextValue {
  active: boolean;
  /**
   * Whether `start` applies now: the gallery is loaded, some image is browsed
   * and no filter is on its way to the URL.
   */
  canStart: boolean;
  /** The selected images, including those no longer in the gallery. */
  selectedFilenames: ReadonlySet<string>;
  /** The selected images in the gallery, in the order shown. */
  selectedImages: readonly GalleryImage[];
  /**
   * The selected images that are no longer in the gallery, which a change
   * to the selection as a whole cannot be made to.
   */
  missingFilenames: readonly string[];
  /**
   * The images the list shows: those the selection works within (and still
   * in the gallery) while active, otherwise those browsed with the filter.
   */
  visibleImages: readonly GalleryImage[];

  /** Starts selecting within the images browsed now, if `canStart`. */
  start(): void;
  /** Stops selecting and forgets the selection. */
  stop(): void;
  /** Selects or deselects the image, and makes it the anchor of a range. */
  toggle(filename: string): void;
  /**
   * Adds the images from the anchor to this one (both included) to the
   * selection; without an anchor, selects this one and makes it the anchor.
   */
  selectRange(filename: string): void;
  selectAll(): void;
  /** Deselects every image, still selecting. */
  clear(): void;
  /** Stops showing or selecting the images no longer in the gallery. */
  dropMissing(): void;
}

const GallerySelectionContext =
  createContext<GallerySelectionContextValue | null>(null);

/**
 * Owns the selection on the list. Mounted by the list page only, so that
 * leaving the list forgets the selection.
 *
 * The images and their metadata stay with `GalleryDataProvider`; the
 * selection keeps filenames only.
 */
export default function GallerySelectionProvider({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { state: data } = useGalleryData();
  const { filter, filteredImages, isFilterPending } = useGalleryBrowsing();
  const origin = serializeFilter(filter);
  const [selection, dispatch] = useReducer(selectionReducer, INACTIVE_SELECTION);
  // The URL decides what is browsed; a selection started with another filter
  // does not survive it.
  if (selection.mode == "active" && selection.origin != origin) {
    dispatch({ type: "stop" });
  }

  const images = data.status == "ready" ? data.images : undefined;
  const value = useMemo((): GallerySelectionContextValue => {
    const canStart =
      images !== undefined && filteredImages.length > 0 && !isFilterPending;
    const actions = {
      start: () => {
        if (canStart) {
          dispatch({
            type: "start",
            origin,
            scope: filteredImages.map((image) => image.filename),
          });
        }
      },
      stop: () => dispatch({ type: "stop" }),
      toggle: (filename: string) => dispatch({ type: "toggle", filename }),
      selectRange: (filename: string) =>
        dispatch({ type: "selectRange", filename }),
      selectAll: () => dispatch({ type: "selectAll" }),
      clear: () => dispatch({ type: "clear" }),
    };
    if (selection.mode == "inactive") {
      return {
        active: false,
        canStart,
        selectedFilenames: new Set(),
        selectedImages: [],
        missingFilenames: [],
        visibleImages: filteredImages,
        ...actions,
        dropMissing: () => {},
      };
    }
    const byFilename = new Map(images?.map((image) => [image.filename, image]));
    const visibleImages = selection.scope.flatMap(
      (filename) => byFilename.get(filename) ?? []
    );
    const missing = selection.scope.filter((f) => !byFilename.has(f));
    return {
      active: true,
      canStart: false,
      selectedFilenames: selection.selected,
      selectedImages: visibleImages.filter((image) =>
        selection.selected.has(image.filename)
      ),
      missingFilenames: missing.filter((f) => selection.selected.has(f)),
      visibleImages,
      ...actions,
      dropMissing: () => dispatch({ type: "exclude", filenames: missing }),
    };
  }, [selection, images, filteredImages, isFilterPending, origin]);

  return (
    <GallerySelectionContext.Provider value={value}>
      {children}
    </GallerySelectionContext.Provider>
  );
}

export function useGallerySelection(): GallerySelectionContextValue {
  const value = useContext(GallerySelectionContext);
  if (value == null) {
    throw new Error(
      "useGallerySelection must be used within GallerySelectionProvider"
    );
  }
  return value;
}
