import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { galleryImageStore, picturesDirectory } from "./image-store";

const SHARED_STORE = Symbol.for("tingtt.gallery.image-store");

let baseDir: string;
let previousBaseDir: string | undefined;

beforeEach(() => {
  baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "gallery-images-"));
  previousBaseDir = process.env.PERSISTENT_DATA_BASEDIR;
  process.env.PERSISTENT_DATA_BASEDIR = baseDir;
  delete (globalThis as Record<symbol, unknown>)[SHARED_STORE];
});

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[SHARED_STORE];
  if (previousBaseDir === undefined) {
    delete process.env.PERSISTENT_DATA_BASEDIR;
  } else {
    process.env.PERSISTENT_DATA_BASEDIR = previousBaseDir;
  }
  fs.rmSync(baseDir, { recursive: true, force: true });
});

describe("picturesDirectory", () => {
  test("creates a missing Pictures directory", () => {
    const directory = picturesDirectory();

    expect(directory).toBe(path.join(baseDir, "Pictures"));
    expect(fs.statSync(directory).isDirectory()).toBe(true);
  });

  test("keeps the images of an existing Pictures directory", () => {
    const image = path.join(baseDir, "Pictures", "a.png");
    fs.mkdirSync(path.dirname(image));
    fs.writeFileSync(image, "image");

    picturesDirectory();

    expect(fs.readFileSync(image, "utf8")).toBe("image");
  });

  test("throws when the directory cannot be created", () => {
    fs.writeFileSync(path.join(baseDir, "Pictures"), "not a directory");

    expect(() => picturesDirectory()).toThrow();
  });
});

describe("galleryImageStore", () => {
  test("lists no images on a fresh volume", () => {
    expect(galleryImageStore().list()).toEqual([]);
    expect(fs.existsSync(path.join(baseDir, "Pictures"))).toBe(true);
  });
});
