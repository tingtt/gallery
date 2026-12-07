import fs from "node:fs";
import path from "node:path";
import imageSize from "image-size";
import env from "@/constants/env";
import type { Image } from "@/features/gallery/model/image";

type ContentTypes = Readonly<Record<string, string>>;

/** Formats of the images listed in the gallery and annotated with metadata. */
const GALLERY_CONTENT_TYPES: ContentTypes = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
};

/**
 * Formats of the image files that can be read and deleted by filename. GIF
 * can be uploaded but is not listed in the gallery.
 */
const STORED_CONTENT_TYPES: ContentTypes = {
  ...GALLERY_CONTENT_TYPES,
  ".gif": "image/gif",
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
 * The image files of the gallery: the regular files with a supported
 * extension directly inside `directory`. Directories, symbolic links and
 * anything a filename could name elsewhere are treated as missing images.
 *
 * GIF files are images only to `read()` and `delete()`, which operate on a
 * known filename; the gallery does not list or annotate them.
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
      .readdirSync(this.directory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && this.pathOf(entry.name) !== undefined)
      .map((entry) => entry.name);
  }

  has(filename: string): boolean {
    const filePath = this.pathOf(filename);
    return filePath !== undefined && isRegularFile(filePath);
  }

  /** Returns `undefined` when the image does not exist. */
  read(filename: string): ImageContent | undefined {
    const filePath = this.pathOf(filename, STORED_CONTENT_TYPES);
    if (filePath === undefined) {
      return undefined;
    }
    let fd: number;
    try {
      // Checks the opened file itself, so that it cannot be replaced between
      // the check and the read. O_NONBLOCK keeps a FIFO from blocking open().
      fd = fs.openSync(
        filePath,
        fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
      );
    } catch (error) {
      if (isMissingFile(error)) {
        return undefined;
      }
      throw error;
    }
    try {
      if (!fs.fstatSync(fd).isFile()) {
        return undefined;
      }
      return {
        content: fs.readFileSync(fd),
        contentType: STORED_CONTENT_TYPES[path.extname(filename)],
      };
    } finally {
      fs.closeSync(fd);
    }
  }

  /** Throws when the image exists but could not be deleted. */
  delete(filename: string): "deleted" | "not-found" {
    const filePath = this.pathOf(filename, STORED_CONTENT_TYPES);
    if (filePath === undefined) {
      return "not-found";
    }
    try {
      if (!isRegularFile(filePath)) {
        return "not-found";
      }
      // Unlinking never follows a symbolic link, even if one replaces the
      // file after the check.
      fs.unlinkSync(filePath);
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

  private pathOf(
    filename: string,
    contentTypes: ContentTypes = GALLERY_CONTENT_TYPES
  ): string | undefined {
    const isPlainName =
      filename === path.basename(filename) &&
      !filename.includes("\\") &&
      !filename.includes("\0");
    if (!isPlainName || !(path.extname(filename) in contentTypes)) {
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

/** Whether `filePath` itself, not what it links to, is a regular file. */
const isRegularFile = (filePath: string) =>
  fs.lstatSync(filePath, { throwIfNoEntry: false })?.isFile() === true;

/** ELOOP: `filePath` is a symbolic link, refused by O_NOFOLLOW. */
const isMissingFile = (error: unknown) =>
  ["ENOENT", "ELOOP"].includes(
    (error as NodeJS.ErrnoException | undefined)?.code ?? ""
  );

/**
 * The persistent `Pictures` directory, created with its parents when missing,
 * such as on a fresh volume. Existing contents are left as they are.
 *
 * Throws when the directory cannot be created.
 */
export function picturesDirectory(): string {
  const directory = path.join(env.PERSISTENT_DATA_BASEDIR, "Pictures");
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}

const SHARED_STORE = Symbol.for("tingtt.gallery.image-store");

/**
 * The store of the persistent `Pictures` directory.
 *
 * Shared through `globalThis` so that every route bundle in the process sees
 * the same caches.
 */
export function galleryImageStore(): ImageStore {
  const registry = globalThis as { [SHARED_STORE]?: ImageStore };
  return (registry[SHARED_STORE] ??= new ImageStore(picturesDirectory()));
}
