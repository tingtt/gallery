"use client";

import { useLayoutEffect, useRef } from "react";
import clsx from "clsx";
import { useGalleryData } from "../client/providers/GalleryDataProvider";
import GalleryTile from "./GalleryTile";

/** Every image in the gallery as a grid of tiles. */
export default function GalleryGrid(): JSX.Element {
  const { state } = useGalleryData();
  const scrolled = useRef(false);

  // Scroll back to `#filename` once the list (possibly fetched asynchronously)
  // has rendered the anchor.
  useLayoutEffect(() => {
    if (scrolled.current || state.status != "ready") {
      return;
    }
    scrolled.current = true;
    const anchorEl = document.getElementById(window.location.hash.slice(1));
    if (anchorEl != undefined) {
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
    <div className={clsx("flex", "flex-wrap", "justify-center")}>
      {state.images.map((image) => (
        <GalleryTile key={image.filename} image={image} />
      ))}
    </div>
  );
}
