"use client";

import { useState } from "react";
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useGalleryData } from "../client/providers/GalleryDataProvider";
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

/** One image of the gallery on the whole screen, with Prev/Next. */
export default function ImageViewer({
  filename,
}: {
  filename: string;
}): JSX.Element {
  const { state, isUpdating, deleteImage } = useGalleryData();
  const router = useRouter();
  const [editingTags, setEditingTags] = useState(false);

  if (state.status == "error") {
    return <div>{state.error}</div>;
  }
  if (state.status == "loading") {
    return <div />;
  }

  const images = state.images;
  const index = images.findIndex((v) => v.filename == filename);
  if (index == -1) {
    return (
      <div className={clsx("min-h-screen", "flex", "items-end", "p-4")}>
        <Link href="/" className={STYLE_ACTION_BTN}>
          ←
        </Link>
        <p className="m-auto">Image not found</p>
      </div>
    );
  }
  const image = images[index];
  const prevFilename = images[index - 1]?.filename ?? "";
  const nextFilename = images[index + 1]?.filename ?? "";

  return (
    <div>
      <div
        className={clsx(
          ["min-h-screen", "w-full"],
          ["flex", "items-end", "justify-start", "p-4"]
        )}
      >
        <div className={clsx("flex", "justify-between", "w-full", "pr-16")}>
          <Link href={`/#${filename}`} className={STYLE_ACTION_BTN}>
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
              disabled={isUpdating}
              onClick={async () => {
                if (!confirm("Are you sure you want to permanently delete it?")) {
                  return;
                }
                try {
                  await deleteImage(filename);
                } catch (error) {
                  alert((error as Error).message);
                  return;
                }
                router.push(prevFilename != "" ? `/#${prevFilename}` : "/");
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
        {prevFilename != "" ? (
          <Link href={`/view/${prevFilename}`} className={STYLE_NEXT_PREV_BTN}>
            {"<"}
          </Link>
        ) : (
          <div />
        )}
        {nextFilename != "" ? (
          <Link href={`/view/${nextFilename}`} className={STYLE_NEXT_PREV_BTN}>
            {">"}
          </Link>
        ) : (
          <div />
        )}
      </div>
      <img
        alt={filename}
        src={`/api/images/${filename}`}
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
