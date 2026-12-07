"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import type { MetadataChange } from "../model/metadata";
import {
  GalleryChangeUnavailableError,
  useGalleryData,
} from "../client/providers/GalleryDataProvider";
import { useGallerySelection } from "../client/providers/GallerySelectionProvider";
import TagEditDialog from "./TagEditDialog";

const STYLE_ACTION_BTN = clsx("btn", "btn-ghost", "btn-sm", "shrink-0");

/**
 * The contents of the list header while selecting: the selection, and the
 * changes made to all of the selected images at once.
 *
 * Escape closes the tag dialog when it is open, otherwise stops selecting.
 */
export default function SelectionToolbar(): JSX.Element {
  const { isUpdating, canChange, updateMetadata } = useGalleryData();
  const {
    selectedFilenames,
    selectedImages,
    missingFilenames,
    stop,
    selectAll,
    clear,
    dropMissing,
  } = useGallerySelection();
  // The images the dialog edits, as selected when it was opened.
  const [editingTagsOf, setEditingTagsOf] = useState<readonly string[]>();

  useEffect(() => {
    if (editingTagsOf !== undefined) {
      // The dialog takes this Escape to close itself.
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key == "Escape" && !e.defaultPrevented) {
        stop();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingTagsOf, stop]);

  // A change to the selection as a whole is made to every selected image or
  // to none; it waits until the missing ones are dropped.
  const editable =
    canChange && selectedImages.length > 0 && missingFilenames.length == 0;
  const filenames = selectedImages.map((image) => image.filename);
  const change = async (change: MetadataChange) => {
    try {
      await updateMetadata(filenames, change);
    } catch (error) {
      // Refused before reaching the server; the disabled controls tell why.
      if (!(error instanceof GalleryChangeUnavailableError)) {
        alert((error as Error).message);
      }
    }
  };

  return (
    <>
      <button
        aria-label="Stop selecting"
        className={clsx("btn", "btn-ghost", "btn-sm", "btn-circle", "shrink-0")}
        onClick={stop}
      >
        ✕
      </button>
      <span
        className={clsx(
          ["flex", "shrink-0", "items-center", "gap-1"],
          ["text-sm", "tabular-nums"]
        )}
      >
        {selectedFilenames.size}
        <span className={clsx("hidden", "sm:inline")}>selected</span>
        {isUpdating && <span className="loading loading-spinner loading-xs" />}
      </span>
      {missingFilenames.length > 0 && (
        <button
          title={`${missingFilenames.length} selected images are no longer in the gallery`}
          className={clsx("btn", "btn-warning", "btn-xs", "shrink-0")}
          onClick={dropMissing}
        >
          {missingFilenames.length} gone · Drop
        </button>
      )}
      <div
        role="toolbar"
        aria-label="Selection"
        className={clsx(
          ["flex", "min-w-0", "grow", "items-center", "gap-1"],
          "overflow-x-auto"
        )}
      >
        {/* Pushed to the end by its auto margin rather than justify-end, which
            would overflow past the start and leave it out of scroll reach. */}
        <button className={clsx(STYLE_ACTION_BTN, "ms-auto")} onClick={selectAll}>
          All
        </button>
        <button
          className={STYLE_ACTION_BTN}
          disabled={selectedFilenames.size == 0}
          onClick={clear}
        >
          None
        </button>
        <button
          aria-label="Edit tags of the selected images"
          className={STYLE_ACTION_BTN}
          disabled={!editable}
          onClick={() => setEditingTagsOf(filenames)}
        >
          #<span className={clsx("hidden", "sm:inline")}>Tags</span>
        </button>
        <button
          aria-label="Add the selected images to favorites"
          className={STYLE_ACTION_BTN}
          disabled={!editable}
          onClick={() => change({ favorite: true })}
        >
          <span className="text-warning">★</span>
          <span className={clsx("hidden", "sm:inline")}>Favorite</span>
        </button>
        <button
          aria-label="Remove the selected images from favorites"
          className={STYLE_ACTION_BTN}
          disabled={!editable}
          onClick={() => change({ favorite: false })}
        >
          ☆<span className={clsx("hidden", "sm:inline")}>Unfavorite</span>
        </button>
      </div>
      {editingTagsOf !== undefined && (
        <TagEditDialog
          filenames={editingTagsOf}
          onClose={() => setEditingTagsOf(undefined)}
        />
      )}
    </>
  );
}
