import {
  accountsForTagPatch,
  withUpdatedMetadata,
  type GalleryImage,
} from "@/features/gallery/model/image";
import type {
  ImageMetadataUpdate,
  MetadataChange,
} from "@/features/gallery/model/metadata";
import type { TagPatch } from "@/features/gallery/model/tag";
import { GalleryApiError } from "../api";

/**
 * The gallery as this client knows it.
 *
 * Once loaded, the images stay `ready` even when a later load fails; then
 * `confirmed` is false until a load succeeds, because the server may hold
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

export interface GallerySnapshot {
  state: GalleryState;
  /** Whether a change is running. */
  isUpdating: boolean;
  /**
   * Whether a change is accepted now: the gallery is loaded and confirmed,
   * and neither a change nor a load is running.
   */
  canChange: boolean;
}

/** A change that was refused before anything was sent to the server. */
export class GalleryChangeUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GalleryChangeUnavailableError";
  }
}

/** The gallery API the gallery data is kept in step with. */
export interface GalleryDataApi {
  fetchImages(): Promise<GalleryImage[]>;
  updateMetadata(
    filenames: readonly string[],
    change: MetadataChange
  ): Promise<ImageMetadataUpdate[]>;
  deleteImage(filename: string): Promise<void>;
  patchTags(patch: TagPatch): Promise<ImageMetadataUpdate[]>;
}

/**
 * Keeps the images of the gallery and runs the changes made to them.
 *
 * Loads and changes run one at a time, in the order they were requested, so
 * every load reflects what the server held after every change this client
 * has reflected, and a load always applies its result. A change is accepted
 * only while nothing else is requested and the gallery is confirmed, and it
 * is reflected only once the server has committed it.
 */
export class GalleryData {
  private snapshot: GallerySnapshot = {
    state: { status: "loading" },
    isUpdating: false,
    canChange: false,
  };
  private readonly listeners = new Set<() => void>();
  /** Settles once every operation requested so far has settled. */
  private queue: Promise<unknown> = Promise.resolve();
  /** Operations requested and not settled yet. */
  private outstanding = 0;
  /** A load requested and not started yet, which a further load joins. */
  private queuedLoad: Promise<boolean> | undefined;
  private changing = false;

  constructor(private readonly api: GalleryDataApi) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): GallerySnapshot => this.snapshot;

  /**
   * Loads the gallery after the operations already requested; resolves
   * whether this load succeeded, which the state then reflects.
   */
  load = (): Promise<boolean> => {
    this.queuedLoad ??= this.enqueue(() => {
      this.queuedLoad = undefined;
      return this.fetch();
    });
    return this.queuedLoad;
  };

  /**
   * Applies the change to the named images, which must all be in the
   * gallery. Rejects with an `Error` whose message is meant for the user.
   */
  updateMetadata = (
    filenames: readonly string[],
    change: MetadataChange
  ): Promise<void> =>
    this.change(
      (images) =>
        filenames.length > 0 &&
        filenames.every((f) => images.some((image) => image.filename == f)),
      () => this.api.updateMetadata(filenames, change),
      withUpdatedMetadata
    );

  deleteImage = (filename: string): Promise<void> =>
    this.change(
      (images) => images.some((image) => image.filename == filename),
      () => this.api.deleteImage(filename),
      (images) => images.filter((image) => image.filename != filename)
    );

  /**
   * Renames a tag on every image of the gallery on the server. Rejects when
   * the new name is already a tag there.
   */
  renameTag = (from: string, to: string): Promise<void> =>
    this.patchTags({ operation: "rename", from, to });

  /** Takes a tag off every image of the gallery on the server. */
  deleteTag = (tag: string): Promise<void> =>
    this.patchTags({ operation: "delete", tag });

  /**
   * Applies the patch to the whole gallery on the server, whatever images
   * this client knows. When the answer shows the images out of date, the
   * patch still resolves as committed, and the gallery is loaded after it.
   */
  private patchTags(patch: TagPatch): Promise<void> {
    return this.change(
      () => true,
      () => this.api.patchTags(patch),
      withUpdatedMetadata,
      (images, updated) => !accountsForTagPatch(images, patch, updated)
    );
  }

  /** Fetches the images; resolves whether they are now reflected. */
  private async fetch(): Promise<boolean> {
    try {
      const images = await this.api.fetchImages();
      this.setState({ status: "ready", images, confirmed: true });
      return true;
    } catch (error) {
      const state = this.snapshot.state;
      this.setState(
        state.status == "ready"
          ? { ...state, confirmed: false }
          : { status: "error", error: (error as Error).message }
      );
      return false;
    }
  }

  /**
   * Runs `request` when a change is accepted now and `targetsExist` holds,
   * then reflects its result through `reflect`. When it is unknown whether
   * the server committed the change, the gallery is loaded again before the
   * change rejects. When the result shows the images out of date
   * (`isOutOfDate`, judged on the images before reflecting it), a load is
   * requested after the change, which resolves as committed whatever the
   * load's outcome.
   */
  private change<T>(
    targetsExist: (images: readonly GalleryImage[]) => boolean,
    request: () => Promise<T>,
    reflect: (images: readonly GalleryImage[], result: T) => GalleryImage[],
    isOutOfDate: (images: readonly GalleryImage[], result: T) => boolean = () =>
      false
  ): Promise<void> {
    const { state, canChange } = this.snapshot;
    if (!canChange || state.status != "ready") {
      return Promise.reject(
        new GalleryChangeUnavailableError(
          this.outstanding > 0
            ? "Another change or reload is in progress"
            : "The gallery must be reloaded before it can be changed"
        )
      );
    }
    if (!targetsExist(state.images)) {
      return Promise.reject(
        new GalleryChangeUnavailableError("The image is no longer in the gallery")
      );
    }

    return this.enqueue(async () => {
      this.changing = true;
      this.publish();
      try {
        let result: T;
        try {
          result = await request();
        } catch (error) {
          if (error instanceof GalleryApiError && error.outcome == "rejected") {
            throw error;
          }
          const loaded = await this.fetch();
          throw new Error(
            loaded
              ? `${(error as Error).message}. The gallery has been reloaded; it shows the change only if the server had applied it by then.`
              : `${(error as Error).message}. Whether the change was applied could not be confirmed; reload the gallery before making another change.`
          );
        }
        const current = this.snapshot.state;
        if (current.status == "ready") {
          if (isOutOfDate(current.images, result)) {
            this.load();
          }
          this.setState({ ...current, images: reflect(current.images, result) });
        }
      } finally {
        this.changing = false;
      }
    });
  }

  /** Runs `operation` once every operation requested before has settled. */
  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    this.outstanding++;
    const result = this.queue.then(operation);
    const settle = () => {
      this.outstanding--;
      this.publish();
    };
    this.queue = result.then(settle, settle);
    this.publish();
    return result;
  }

  private setState(state: GalleryState) {
    this.snapshot = { ...this.snapshot, state };
    this.publish();
  }

  /** Derives the flags from the state and the operations, and notifies. */
  private publish() {
    const { state } = this.snapshot;
    const isUpdating = this.changing;
    const canChange =
      state.status == "ready" && state.confirmed && this.outstanding == 0;
    if (
      isUpdating != this.snapshot.isUpdating ||
      canChange != this.snapshot.canChange
    ) {
      this.snapshot = { ...this.snapshot, isUpdating, canChange };
    }
    this.listeners.forEach((listener) => listener());
  }
}
