"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { MetadataChange } from "@/features/gallery/model/metadata";
import * as api from "../api";
import { GalleryData, type GalleryState } from "./gallery-data";

export {
  GalleryChangeUnavailableError,
  type GalleryState,
} from "./gallery-data";

/**
 * The images in the gallery and the changes that can be made to them.
 *
 * Changes run one at a time, never alongside a reload, and are reflected
 * only once the server has committed them. A change is accepted only while
 * `canChange`; otherwise it rejects with `GalleryChangeUnavailableError`
 * without contacting the server. Any other rejection is an `Error` whose
 * message is meant for the user; when it is unknown whether the server
 * committed the change, the gallery is reloaded before it rejects, and if
 * that reload fails the gallery stays unconfirmed until a reload succeeds.
 */
export interface GalleryDataContextValue {
  state: GalleryState;
  /** Whether a change is running. */
  isUpdating: boolean;
  /**
   * Whether a change is accepted now: the gallery is loaded and confirmed,
   * and no change or reload is running.
   */
  canChange: boolean;

  /** Loads the gallery again; the outcome is reflected in `state`. */
  reload(): Promise<void>;

  updateMetadata(
    filenames: readonly string[],
    change: MetadataChange
  ): Promise<void>;

  deleteImage(filename: string): Promise<void>;

  /**
   * Renames a tag on every image of the gallery on the server, whatever
   * images are loaded here. Rejects when `to` is already a tag there.
   *
   * Both tag changes resolve once committed. When the answer shows that the
   * images loaded here were out of date, the gallery is reloaded after that,
   * and a failed reload leaves it unconfirmed without undoing the change.
   */
  renameTag(from: string, to: string): Promise<void>;
  /** Takes a tag off every image of the gallery on the server. */
  deleteTag(tag: string): Promise<void>;
}

const GalleryDataContext = createContext<GalleryDataContextValue | null>(null);

/**
 * Owns the images of the gallery and their metadata.
 *
 * Mounted in the `(view)` layout, so the images are fetched once and survive
 * client-side navigation (Link, Prev/Next, browser Back) between the list and
 * detail pages. Leaving the group (e.g. to `/upload`) unmounts it, so the
 * images are fetched again on return and reflect new uploads.
 */
export default function GalleryDataProvider({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [data] = useState(() => new GalleryData(api));
  const snapshot = useSyncExternalStore(
    data.subscribe,
    data.getSnapshot,
    data.getSnapshot
  );

  useEffect(() => {
    data.load();
  }, [data]);

  const value = useMemo(
    () => ({
      ...snapshot,
      reload: async () => {
        await data.load();
      },
      updateMetadata: data.updateMetadata,
      deleteImage: data.deleteImage,
      renameTag: data.renameTag,
      deleteTag: data.deleteTag,
    }),
    [snapshot, data]
  );

  return (
    <GalleryDataContext.Provider value={value}>
      {children}
    </GalleryDataContext.Provider>
  );
}

export function useGalleryData(): GalleryDataContextValue {
  const value = useContext(GalleryDataContext);
  if (value == null) {
    throw new Error("useGalleryData must be used within GalleryDataProvider");
  }
  return value;
}
