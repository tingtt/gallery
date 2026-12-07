import fs from "node:fs";
import path from "node:path";
import imageSize from "image-size";
import env from "@/constants/env";
import type { Image } from "@/features/gallery/model/image";

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
};

export interface ImageContent {
  content: Buffer;
  contentType: string;
}

interface Size {
  width?: number;
  height?: number;
}

/**
 * The image files of the gallery: the files with a supported extension
 * directly inside `directory`. A filename that could name anything else is
 * treated as a missing image.
 *
 * Modification times and sizes are cached per filename until the image is
 * deleted through this store.
 */
export class ImageStore {
  private readonly modifiedTimes = new Map<string, number>();
  private readonly sizes = new Map<string, Size>();

  constructor(private readonly directory: string) {}

  /** All images, most recently modified first. */
  list(): Image[] {
    return this.filenames()
      .map((filename) => ({ filename, time: this.modifiedTime(filename) }))
      .sort((a, b) => b.time - a.time)
      .map(({ filename }) => ({ filename, ...this.size(filename) }));
  }

  filenames(): string[] {
    return fs
      .readdirSync(this.directory)
      .filter((filename) => this.pathOf(filename) !== undefined);
  }

  has(filename: string): boolean {
    const filePath = this.pathOf(filename);
    return (
      filePath !== undefined &&
      fs.statSync(filePath, { throwIfNoEntry: false })?.isFile() === true
    );
  }

  /** Returns `undefined` when the image does not exist. */
  read(filename: string): ImageContent | undefined {
    const filePath = this.pathOf(filename);
    if (filePath === undefined) {
      return undefined;
    }
    try {
      return {
        content: fs.readFileSync(filePath),
        contentType: CONTENT_TYPES[path.extname(filename)],
      };
    } catch (error) {
      if (isMissingFile(error)) {
        return undefined;
      }
      throw error;
    }
  }

  /** Throws when the image exists but could not be deleted. */
  delete(filename: string): "deleted" | "not-found" {
    const filePath = this.pathOf(filename);
    if (filePath === undefined) {
      return "not-found";
    }
    try {
      fs.rmSync(filePath);
      return "deleted";
    } catch (error) {
      if (isMissingFile(error)) {
        return "not-found";
      }
      throw error;
    } finally {
      this.modifiedTimes.delete(filename);
      this.sizes.delete(filename);
    }
  }

  private pathOf(filename: string): string | undefined {
    const isPlainName =
      filename === path.basename(filename) &&
      !filename.includes("\\") &&
      !filename.includes("\0");
    if (!isPlainName || !(path.extname(filename) in CONTENT_TYPES)) {
      return undefined;
    }
    return path.join(this.directory, filename);
  }

  private modifiedTime(filename: string): number {
    const cached = this.modifiedTimes.get(filename);
    if (cached !== undefined) {
      console.log(`inspect image mtime: cache hit (${filename})`);
      return cached;
    }
    console.log(`inspect image mtime: cached (${filename})`);
    const time = fs.statSync(path.join(this.directory, filename)).mtime.getTime();
    this.modifiedTimes.set(filename, time);
    return time;
  }

  private size(filename: string): Size {
    const cached = this.sizes.get(filename);
    if (cached !== undefined) {
      console.log(`inspect image size: cache hit (${filename})`);
      return cached;
    }
    console.log(`inspect image size: cached (${filename})`);
    let size: Size;
    try {
      const { width, height } = imageSize(path.join(this.directory, filename));
      size = { width, height };
    } catch {
      size = {};
    }
    this.sizes.set(filename, size);
    return size;
  }
}

const isMissingFile = (error: unknown) =>
  (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";

const SHARED_STORE = Symbol.for("tingtt.gallery.image-store");

/**
 * The store of the persistent `Pictures` directory.
 *
 * Shared through `globalThis` so that every route bundle in the process sees
 * the same caches.
 */
export function galleryImageStore(): ImageStore {
  const registry = globalThis as { [SHARED_STORE]?: ImageStore };
  return (registry[SHARED_STORE] ??= new ImageStore(
    path.join(env.PERSISTENT_DATA_BASEDIR, "Pictures")
  ));
}
