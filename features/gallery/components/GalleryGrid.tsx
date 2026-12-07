"use client";

import { useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import { NO_FILTER } from "../model/filter";
import { anchorOf } from "../client/filter-url";
import { useGalleryData } from "../client/providers/GalleryDataProvider";
import { useGalleryBrowsing } from "../client/providers/GalleryBrowsingProvider";
import { useGallerySelection } from "../client/providers/GallerySelectionProvider";
import GalleryTile from "./GalleryTile";
import TagEditDialog from "./TagEditDialog";

/**
 * The images of the list, as a grid of tiles: those browsed with the filter,
 * or, while selecting, those the selection works within.
 */
export default function GalleryGrid(): JSX.Element {
  const { state } = useGalleryData();
  const { updateFilter, imageHref } = useGalleryBrowsing();
  const selection = useGallerySelection();
  const { visibleImages } = selection;
  // Held here, not in a tile, so that the dialog stays open when editing
  // takes its image out of the filter (and its tile out of the grid).
  const [editingTagsOf, setEditingTagsOf] = useState<string>();
  const scrolled = useRef(false);

  // Scroll back to `#filename` once the list (possibly fetched asynchronously)
  // has rendered the anchor.
  useLayoutEffect(() => {
    if (scrolled.current || state.status != "ready") {
      return;
    }
    scrolled.current = true;
    const anchor = anchorOf(window.location.hash);
    const anchorEl = anchor && document.getElementById(anchor);
    if (anchorEl) {
      anchorEl.scrollIntoView();
    }
  }, [state]);

  if (state.status == "error") {
    return <div>{state.error}</div>;
  }
  if (state.status == "loading") {
    return <div />;
  }

  return (
    <>
      {state.images.length == 0 ? (
        <p className={clsx("p-8", "text-center", "opacity-70")}>
          No images in the gallery yet.
        </p>
      ) : !selection.active && visibleImages.length == 0 ? (
        <div
          className={clsx(
            ["flex", "flex-col", "items-center", "gap-3", "p-8"],
            "text-center"
          )}
        >
          <p className="opacity-70">No images match the filters.</p>
          <button
            className={clsx("btn", "btn-sm")}
            onClick={() => updateFilter(() => NO_FILTER)}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className={clsx("flex", "flex-wrap", "justify-center")}>
          {visibleImages.map((image) => (
            <GalleryTile
              key={image.filename}
              image={image}
              mode={
                selection.active
                  ? {
                      kind: "select",
                      selected: selection.selectedFilenames.has(image.filename),
                      onSelect: (range) =>
                        range
                          ? selection.selectRange(image.filename)
                          : selection.toggle(image.filename),
                    }
                  : {
                      kind: "browse",
                      href: imageHref(image.filename),
                      onEditTags: () => setEditingTagsOf(image.filename),
                    }
              }
            />
          ))}
        </div>
      )}
      {editingTagsOf !== undefined && (
        <TagEditDialog
          filenames={[editingTagsOf]}
          onClose={() => setEditingTagsOf(undefined)}
        />
      )}
    </>
  );
}
