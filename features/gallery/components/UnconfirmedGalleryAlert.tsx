"use client";

import { useState } from "react";
import clsx from "clsx";
import { useGalleryData } from "../client/providers/GalleryDataProvider";

/**
 * Tells that the gallery shown may differ from the server, and lets the user
 * load it again.
 *
 * Shown as a toast over the page, or `inline` in the flow of a modal dialog,
 * which keeps the page's toast out of reach while it is open.
 */
export default function UnconfirmedGalleryAlert({
  inline = false,
}: {
  inline?: boolean;
}): JSX.Element | null {
  const { state, reload } = useGalleryData();
  const [reloading, setReloading] = useState(false);

  if (state.status != "ready" || state.confirmed) {
    return null;
  }
  const alert = (
    <div role="alert" className={clsx("alert", "alert-warning")}>
      <span>The gallery could not be loaded; it may be out of date.</span>
      <button
        className={clsx("btn", "btn-sm")}
        disabled={reloading}
        onClick={async () => {
          setReloading(true);
          await reload();
          setReloading(false);
        }}
      >
        Retry
      </button>
    </div>
  );
  return inline ? (
    alert
  ) : (
    <div className={clsx("toast", "toast-top", "toast-center", "z-20")}>
      {alert}
    </div>
  );
}
