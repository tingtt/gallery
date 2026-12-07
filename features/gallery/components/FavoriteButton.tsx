"use client";

import { useState } from "react";
import type { GalleryImage } from "../model/image";
import { useGalleryData } from "../client/providers/GalleryDataProvider";

/** Toggles whether the image is a favorite. */
export default function FavoriteButton({
  image,
  className,
}: {
  image: GalleryImage;
  className?: string;
}): JSX.Element {
  const { isUpdating, updateMetadata } = useGalleryData();
  const [pending, setPending] = useState(false);
  const { favorite } = image.metadata;

  return (
    <button
      aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
      aria-pressed={favorite}
      disabled={isUpdating}
      className={className}
      onClick={async () => {
        setPending(true);
        try {
          await updateMetadata([image.filename], { favorite: !favorite });
        } catch (error) {
          alert((error as Error).message);
        } finally {
          setPending(false);
        }
      }}
    >
      {pending ? (
        <span className="loading loading-spinner loading-xs" />
      ) : favorite ? (
        <span className="text-warning">★</span>
      ) : (
        "☆"
      )}
    </button>
  );
}
