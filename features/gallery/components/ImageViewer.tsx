"use client";

import { useState } from "react";
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useGalleryData } from "../client/providers/GalleryDataProvider";
import { useGalleryBrowsing } from "../client/providers/GalleryBrowsingProvider";
import FavoriteButton from "./FavoriteButton";
import TagEditDialog from "./TagEditDialog";

const STYLE_NEXT_PREV_BTN = clsx(
  "z-10",
  "btn",
  "btn-ghost",
  "no-animation",
  "h-40"
);

const STYLE_ACTION_BTN = clsx("btn", "btn-circle", "btn-ghost", "z-10");

/**
 * One image of the gallery on the whole screen, with Prev/Next through the
 * images browsed.
 *
 * The image is shown as long as it is in the gallery, even when it does not
 * match the filter (e.g. after it is removed from the favorites while only
 * favorites are browsed); Prev/Next then lead to the nearest matching images.
 */
export default function ImageViewer({
  filename,
}: {
  filename: string;
}): JSX.Element {
  const { state, canChange, deleteImage } = useGalleryData();
  const { getAdjacentImages, getReturnImage, galleryHref, imageHref } =
    useGalleryBrowsing();
  const router = useRouter();
  const [editingTags, setEditingTags] = useState(false);

  if (state.status == "error") {
    return <div>{state.error}</div>;
  }
  if (state.status == "loading") {
    return <div />;
  }

  const image = state.images.find((v) => v.filename == filename);
  if (image === undefined) {
    return (
      <div className={clsx("min-h-screen", "flex", "items-end", "p-4")}>
        <Link href={galleryHref()} className={STYLE_ACTION_BTN}>
          ←
        </Link>
        <p className="m-auto">Image not found</p>
      </div>
    );
  }
  const { prev, next } = getAdjacentImages(filename);

  return (
    <div>
      <div
        className={clsx(
          ["min-h-screen", "w-full"],
          ["flex", "items-end", "justify-start", "p-4"]
        )}
      >
        <div className={clsx("flex", "justify-between", "w-full", "pr-16")}>
          <Link
            href={galleryHref(getReturnImage(filename)?.filename)}
            className={STYLE_ACTION_BTN}
          >
            ←
          </Link>
          <div className={clsx("flex", "gap-2")}>
            <FavoriteButton image={image} className={STYLE_ACTION_BTN} />
            <button
              aria-label="Edit tags"
              className={STYLE_ACTION_BTN}
              onClick={() => setEditingTags(true)}
            >
              #
            </button>
            <button
              aria-label="Delete"
              className={STYLE_ACTION_BTN}
              disabled={!canChange}
              onClick={async () => {
                if (!confirm("Are you sure you want to permanently delete it?")) {
                  return;
                }
                // The list returns to where the image was browsed before
                // its deletion: the previous image, or else the next one.
                const returnTo = galleryHref((prev ?? next)?.filename);
                try {
                  await deleteImage(filename);
                } catch (error) {
                  alert((error as Error).message);
                  return;
                }
                router.push(returnTo);
              }}
            >
              x
            </button>
          </div>
        </div>
      </div>
      <div
        className={clsx(
          ["absolute", "top-0"],
          ["min-h-screen", "w-full"],
          ["flex", "items-center", "justify-between"]
        )}
      >
        {prev !== undefined ? (
          <Link href={imageHref(prev.filename)} className={STYLE_NEXT_PREV_BTN}>
            {"<"}
          </Link>
        ) : (
          <div />
        )}
        {next !== undefined ? (
          <Link href={imageHref(next.filename)} className={STYLE_NEXT_PREV_BTN}>
            {">"}
          </Link>
        ) : (
          <div />
        )}
      </div>
      <img
        alt={filename}
        src={`/api/images/${encodeURIComponent(filename)}`}
        className={clsx(
          ["absolute", "top-0"],
          ["object-contain", "h-screen", "w-full"]
        )}
        width={image.width}
        height={image.height}
      />
      {editingTags && (
        <TagEditDialog
          filenames={[filename]}
          onClose={() => setEditingTags(false)}
        />
      )}
    </div>
  );
}
