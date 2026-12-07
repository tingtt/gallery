"use client";

import { useState } from "react";
import clsx from "clsx";
import Link from "next/link";
import type { GalleryImage } from "../model/image";
import FavoriteButton from "./FavoriteButton";
import TagEditDialog from "./TagEditDialog";

const VISIBLE_TAGS = 3;

const STYLE_OVERLAY_BUTTON = clsx(
  ["absolute", "btn", "btn-circle", "btn-sm"],
  ["border-none", "bg-black/40", "text-white", "hover:bg-black/60"]
);

/**
 * An image that opens its detail page, overlaid with its metadata and the
 * controls to edit it.
 *
 * The controls are siblings of the link, so using them never opens the image.
 */
export default function GalleryTile({
  image,
}: {
  image: GalleryImage;
}): JSX.Element {
  const [editingTags, setEditingTags] = useState(false);
  const { tags } = image.metadata;

  return (
    <div
      id={image.filename}
      className={clsx("group", "relative", "h-[320px]", "w-[320px]")}
    >
      <Link href={`/view/${image.filename}`} prefetch={false}>
        <img
          className={clsx("object-cover", "h-[320px]", "w-[320px]")}
          alt={image.filename}
          src={`/api/images/${image.filename}`}
          width={image.width ?? 320}
          height={image.height ?? 320}
          loading="lazy"
        />
      </Link>
      <FavoriteButton
        image={image}
        className={clsx(STYLE_OVERLAY_BUTTON, "top-2", "right-2")}
      />
      {tags.length > 0 && (
        <ul
          aria-label="Tags"
          className={clsx(
            ["pointer-events-none", "absolute", "bottom-3", "left-2", "right-12"],
            ["flex", "gap-1", "overflow-hidden"]
          )}
        >
          {tags.slice(0, VISIBLE_TAGS).map((tag) => (
            <li
              key={tag}
              className={clsx(
                ["badge", "badge-sm", "min-w-0", "max-w-[8rem]"],
                ["border-none", "bg-black/50", "text-white"]
              )}
            >
              <span className="truncate">{tag}</span>
            </li>
          ))}
          {tags.length > VISIBLE_TAGS && (
            <li
              className={clsx(
                ["badge", "badge-sm", "shrink-0"],
                ["border-none", "bg-black/50", "text-white"]
              )}
            >
              +{tags.length - VISIBLE_TAGS}
            </li>
          )}
        </ul>
      )}
      <button
        aria-label="Edit tags"
        className={clsx(
          STYLE_OVERLAY_BUTTON,
          ["bottom-2", "right-2"],
          // Shown on hover or focus where a pointer can hover; always on touch.
          ["opacity-0", "group-hover:opacity-100", "focus-visible:opacity-100"],
          "[@media(hover:none)]:opacity-100"
        )}
        onClick={() => setEditingTags(true)}
      >
        #
      </button>
      {editingTags && (
        <TagEditDialog
          filenames={[image.filename]}
          onClose={() => setEditingTags(false)}
        />
      )}
    </div>
  );
}
