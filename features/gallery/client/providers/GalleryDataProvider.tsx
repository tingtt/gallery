"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  withUpdatedMetadata,
  type GalleryImage,
} from "@/features/gallery/model/image";
import type { MetadataChange } from "@/features/gallery/model/metadata";
import * as api from "../api";

/**
 * The gallery as this client knows it.
 *
 * Once loaded, the images stay `ready` even when a later reload fails; then
 * `confirmed` is false until a reload succeeds, because the server may hold
 * changes the images do not show.
 */
export type GalleryState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | {
      status: "ready";
      images: readonly GalleryImage[];
      confirmed: boolean;
    };

/**
 * The images in the gallery and the changes that can be made to them.
 *
 * Changes run one at a time and are reflected only once the server has
 * committed them. A change rejects with an `Error` whose message is meant for
 * the user; when it is unknown whether the server committed it, the gallery
 * is reloaded before it rejects.
 */
export interface GalleryDataContextValue {
  state: GalleryState;
  /** Whether a change is running; another change cannot start meanwhile. */
  isUpdating: boolean;

  /** Loads the gallery again; the outcome is reflected in `state`. */
  reload(): Promise<void>;

  updateMetadata(
    filenames: readonly string[],
    change: MetadataChange
  ): Promise<void>;

  deleteImage(filename: string): Promise<void>;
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
  const [state, setState] = useState<GalleryState>({ status: "loading" });
  const [isUpdating, setIsUpdating] = useState(false);
  const updating = useRef(false);
  // Advanced whenever a reload starts or a change is reflected, so that only
  // the latest reload, and none started before a reflected change, applies.
  const revision = useRef(0);

  /** Loads the gallery; resolves whether the gallery is now confirmed. */
  const load = useCallback(async (): Promise<boolean> => {
    const started = ++revision.current;
    try {
      const images = await api.fetchImages();
      if (revision.current == started) {
        setState({ status: "ready", images, confirmed: true });
      }
      return true;
    } catch (error) {
      if (revision.current == started) {
        setState((state) =>
          state.status == "ready"
            ? { ...state, confirmed: false }
            : { status: "error", error: (error as Error).message }
        );
      }
      return false;
    }
  }, []);

  const reload = useCallback(async () => {
    await load();
  }, [load]);

  /**
   * Runs `request` unless another change is running, then reflects its
   * result through `reflect`.
   */
  const change = useCallback(
    async <T,>(
      request: () => Promise<T>,
      reflect: (images: readonly GalleryImage[], result: T) => GalleryImage[]
    ): Promise<void> => {
      if (updating.current) {
        throw new Error("Another change is in progress");
      }
      updating.current = true;
      setIsUpdating(true);
      try {
        let result: T;
        try {
          result = await request();
        } catch (error) {
          if (error instanceof api.GalleryApiError && error.outcome == "rejected") {
            throw error;
          }
          const confirmed = await load();
          throw new Error(
            confirmed
              ? `${(error as Error).message}. The gallery has been reloaded to show whether the change was applied.`
              : `${(error as Error).message}. Whether the change was applied could not be confirmed.`
          );
        }
        revision.current++;
        setState((state) =>
          state.status == "ready"
            ? { ...state, images: reflect(state.images, result) }
            : state
        );
      } finally {
        updating.current = false;
        setIsUpdating(false);
      }
    },
    [load]
  );

  const updateMetadata = useCallback(
    (filenames: readonly string[], metadataChange: MetadataChange) =>
      change(
        () => api.updateMetadata(filenames, metadataChange),
        withUpdatedMetadata
      ),
    [change]
  );

  const deleteImage = useCallback(
    (filename: string) =>
      change(
        () => api.deleteImage(filename),
        (images) => images.filter((image) => image.filename != filename)
      ),
    [change]
  );

  useEffect(() => {
    load();
  }, [load]);

  const value = useMemo(
    () => ({ state, isUpdating, reload, updateMetadata, deleteImage }),
    [state, isUpdating, reload, updateMetadata, deleteImage]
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
