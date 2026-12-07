"use client";

import clsx from "clsx";
import Link from "next/link";
import type { GalleryImage } from "../model/image";
import FavoriteButton from "./FavoriteButton";

const VISIBLE_TAGS = 3;

const STYLE_OVERLAY_BUTTON = clsx(
  ["absolute", "btn", "btn-circle", "btn-sm"],
  ["border-none", "bg-black/40", "text-white", "hover:bg-black/60"]
);

/**
 * How a tile responds: browsing opens the image and edits it alone; selecting
 * selects it (and, with Shift, the range up to it) for editing together.
 */
export type GalleryTileMode =
  | {
      kind: "browse";
      /** The detail page of the image. */
      href: string;
      onEditTags(): void;
    }
  | {
      kind: "select";
      selected: boolean;
      onSelect(range: boolean): void;
    };

/**
 * An image overlaid with its metadata. Browsing, it opens its detail page and
 * offers the controls to edit it; selecting, the whole tile toggles whether it
 * is selected and the metadata is shown only.
 *
 * The controls are siblings of the link, so using them never opens the image.
 * The tile is scrolled to below the sticky header of the list.
 */
export default function GalleryTile({
  image,
  mode,
}: {
  image: GalleryImage;
  mode: GalleryTileMode;
}): JSX.Element {
  const { tags, favorite } = image.metadata;
  const picture = (
    <img
      className={clsx("object-cover", "h-[320px]", "w-[320px]")}
      alt={image.filename}
      src={`/api/images/${encodeURIComponent(image.filename)}`}
      width={image.width ?? 320}
      height={image.height ?? 320}
      loading="lazy"
    />
  );
  return (
    <div
      id={image.filename}
      className={clsx("group", "relative", "h-[320px]", "w-[320px]", "scroll-mt-14")}
    >
      {mode.kind == "browse" ? (
        <>
          <Link href={mode.href} prefetch={false}>
            {picture}
          </Link>
          <FavoriteButton
            image={image}
            className={clsx(STYLE_OVERLAY_BUTTON, "top-2", "right-2")}
          />
        </>
      ) : (
        // One button for the whole tile, so that a click toggles it once
        // wherever it lands; the checkbox mark inside only shows the state.
        <button
          type="button"
          aria-pressed={mode.selected}
          aria-label={`Select ${image.filename}`}
          className={clsx(
            ["block", "h-full", "w-full", "select-none"],
            mode.selected && [
              "outline",
              "outline-4",
              "-outline-offset-4",
              "outline-primary",
            ]
          )}
          onClick={(e) => mode.onSelect(e.shiftKey)}
        >
          {picture}
          <span
            className={clsx(
              ["pointer-events-none", "absolute", "inset-0"],
              mode.selected && "bg-primary/25"
            )}
          />
          {/* daisyUI draws the checked mark from aria-checked; the state
              itself is announced by aria-pressed of the button. */}
          <span
            aria-hidden
            aria-checked={mode.selected}
            className={clsx(
              ["pointer-events-none", "absolute", "left-2", "top-2"],
              ["checkbox", "checkbox-primary", "bg-base-100/80"]
            )}
          />
          {favorite && (
            <span
              aria-label="Favorite"
              className={clsx(
                ["absolute", "right-2", "top-2"],
                ["flex", "h-8", "w-8", "items-center", "justify-center"],
                ["rounded-full", "bg-black/40", "text-warning"]
              )}
            >
              ★
            </span>
          )}
        </button>
      )}
      {tags.length > 0 && (
        <ul
          aria-label="Tags"
          className={clsx(
            ["pointer-events-none", "absolute", "bottom-3", "left-2"],
            mode.kind == "browse" ? "right-12" : "right-2",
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
      {mode.kind == "browse" && (
        <button
          aria-label="Edit tags"
          className={clsx(
            STYLE_OVERLAY_BUTTON,
            ["bottom-2", "right-2"],
            // Shown on hover or focus where a pointer can hover; always on touch.
            ["opacity-0", "group-hover:opacity-100", "focus-visible:opacity-100"],
            "[@media(hover:none)]:opacity-100"
          )}
          onClick={mode.onEditTags}
        >
          #
        </button>
      )}
    </div>
  );
}
