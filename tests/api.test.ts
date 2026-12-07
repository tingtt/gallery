import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { NextRequest } from "next/server";

const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "gallery-api-"));
const picturesDir = path.join(baseDir, "Pictures");
const dbPath = path.join(baseDir, "metadata.sqlite3");

let images: typeof import("@/app/api/images/route");
let image: typeof import("@/app/api/images/[filename]/route");
let metadata: typeof import("@/app/api/images/metadata/route");
let tags: typeof import("@/app/api/tags/route");

beforeAll(async () => {
  images = await import("@/app/api/images/route");
  image = await import("@/app/api/images/[filename]/route");
  metadata = await import("@/app/api/images/metadata/route");
  tags = await import("@/app/api/tags/route");
});

// 1x1 PNG
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64"
);

const addImage = (filename: string, modifiedAt: number) => {
  const file = path.join(picturesDir, filename);
  fs.writeFileSync(file, filename.endsWith(".png") ? PNG : "not an image");
  fs.utimesSync(file, modifiedAt, modifiedAt);
};

const db = () => new DatabaseSync(dbPath);
const sql = (statement: string) => {
  const conn = db();
  try {
    conn.exec(statement);
  } finally {
    conn.close();
  }
};
const metadataRows = () => {
  const conn = db();
  try {
    return {
      images: conn.prepare("SELECT filename, favorite FROM image_metadata ORDER BY filename").all(),
      tags: conn.prepare("SELECT filename, tag FROM image_tags ORDER BY filename, tag").all(),
    };
  } finally {
    conn.close();
  }
};

const request = (url: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const patchMetadata = (body: unknown) =>
  metadata.PATCH(request("/api/images/metadata", "PATCH", body));
const patchTags = (body: unknown) => tags.PATCH(request("/api/tags", "PATCH", body));
const deleteImage = (filename: string) =>
  image.DELETE(request(`/api/images/${filename}`, "DELETE"), { params: { filename } });
const list = async () => (await images.GET()).json();

/**
 * The shared stores resolve the persistent directory when they are created.
 * Dropping them, whoever created them, makes the routes resolve `baseDir` and
 * nothing else on their next use.
 */
const resetSharedStores = () => {
  const shared = globalThis as Record<symbol, { close?: () => void } | undefined>;
  shared[Symbol.for("tingtt.gallery.metadata-store")]?.close?.();
  delete shared[Symbol.for("tingtt.gallery.metadata-store")];
  delete shared[Symbol.for("tingtt.gallery.image-store")];
};
const originalBaseDir = process.env.PERSISTENT_DATA_BASEDIR;

beforeEach(() => {
  process.env.PERSISTENT_DATA_BASEDIR = baseDir;
  resetSharedStores();
  fs.rmSync(baseDir, { recursive: true, force: true });
  fs.mkdirSync(picturesDir, { recursive: true });
  addImage("old.png", 1_000);
  addImage("new.png", 3_000);
  addImage("video.mp4", 2_000);
  fs.writeFileSync(path.join(picturesDir, "ignored.txt"), "");
  // Uploadable, served and deletable, but not listed in the gallery.
  fs.writeFileSync(path.join(picturesDir, "anim.gif"), "GIF89a");
  fs.writeFileSync(path.join(baseDir, "secret.png"), PNG);
  // Entries with an image extension that are not images.
  fs.mkdirSync(path.join(picturesDir, "dir.png"));
  fs.symlinkSync(path.join(baseDir, "secret.png"), path.join(picturesDir, "link.png"));
});

afterAll(() => {
  resetSharedStores();
  if (originalBaseDir === undefined) {
    delete process.env.PERSISTENT_DATA_BASEDIR;
  } else {
    process.env.PERSISTENT_DATA_BASEDIR = originalBaseDir;
  }
  fs.rmSync(baseDir, { recursive: true, force: true });
});

describe("GET /api/images", () => {
  test("lists images newest first with default metadata, uncached", async () => {
    const res = images.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual([
      { filename: "new.png", width: 1, height: 1, metadata: { tags: [], favorite: false } },
      { filename: "video.mp4", metadata: { tags: [], favorite: false } },
      { filename: "old.png", width: 1, height: 1, metadata: { tags: [], favorite: false } },
    ]);
  });

  test("does not list images that only remain as metadata", async () => {
    await patchMetadata({ filenames: ["old.png"], favorite: true });
    fs.rmSync(path.join(picturesDir, "old.png"));
    expect((await list()).map((i: { filename: string }) => i.filename)).toEqual([
      "new.png",
      "video.mp4",
    ]);
  });

  test("fails instead of hiding metadata that cannot be read", async () => {
    await patchMetadata({ filenames: ["old.png"], favorite: true });
    sql("PRAGMA user_version = 99");
    const shared = globalThis as Record<symbol, { close: () => void }>;
    shared[Symbol.for("tingtt.gallery.metadata-store")].close();
    const res = images.GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Failed to list images" });
  });
});

describe("GET /api/images/[filename]", () => {
  test("keeps serving image content with private caching", async () => {
    const res = await image.GET(request("/api/images/new.png", "GET"), {
      params: { filename: "new.png" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=300");
  });

  test("serves a GIF file, which the gallery does not list", async () => {
    const res = await image.GET(request("/api/images/anim.gif", "GET"), {
      params: { filename: "anim.gif" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/gif");
    expect(await res.text()).toBe("GIF89a");
  });

  test.each([["../secret.png"], ["link.png"], ["dir.png"]])(
    "does not serve %s, which is not a file in the pictures directory",
    async (filename) => {
      const res = await image.GET(request("/api/images/x", "GET"), {
        params: { filename },
      });
      expect(res.status).toBe(404);
    }
  );
});

describe("PATCH /api/images/metadata", () => {
  test("applies one change to several images and returns their metadata", async () => {
    await patchMetadata({ filenames: ["old.png"], tags: { add: ["Landscape"] } });
    const res = await patchMetadata({
      filenames: ["old.png", "new.png", "old.png"],
      tags: { add: [" Nature "], remove: ["Unsorted"] },
      favorite: true,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      updated: [
        { filename: "old.png", metadata: { tags: ["Landscape", "Nature"], favorite: true } },
        { filename: "new.png", metadata: { tags: ["Nature"], favorite: true } },
      ],
    });
    const listed = await list();
    expect(listed.find((i: { filename: string }) => i.filename === "video.mp4").metadata).toEqual({
      tags: [],
      favorite: false,
    });
  });

  test.each([
    ["invalid JSON", "{"],
    ["no filenames", { filenames: [], favorite: true }],
    ["filename of wrong type", { filenames: [1], favorite: true }],
    ["favorite of wrong type", { filenames: ["old.png"], favorite: "yes" }],
    ["tags of wrong type", { filenames: ["old.png"], tags: { add: "x" } }],
    ["empty tag", { filenames: ["old.png"], tags: { add: ["  "] } }],
    ["no change", { filenames: ["old.png"], tags: { add: [] } }],
    ["ambiguous tag", { filenames: ["old.png"], tags: { add: ["A"], remove: [" A"] } }],
    ["unknown field", { filenames: ["old.png"], favourite: true }],
  ])("rejects %s with 400", async (_, body) => {
    const res = await patchMetadata(body);
    expect(res.status).toBe(400);
    expect(typeof (await res.json()).error).toBe("string");
  });

  test.each([
    ["missing.png"],
    ["../secret.png"],
    ["ignored.txt"],
    ["dir.png"],
    ["link.png"],
    ["anim.gif"],
  ])(
    "rejects the whole update when %s is not an image",
    async (missing) => {
      await patchMetadata({ filenames: ["old.png"], tags: { add: ["Before"] } });
      const before = metadataRows();
      const res = await patchMetadata({
        filenames: ["old.png", missing],
        tags: { add: ["After"] },
        favorite: true,
      });
      expect(res.status).toBe(404);
      expect(metadataRows()).toEqual(before);
    }
  );

  test("rolls back every image when persisting fails midway", async () => {
    await patchMetadata({ filenames: ["old.png"], tags: { add: ["Before"] } });
    const before = metadataRows();
    sql(`CREATE TRIGGER fail_on_new BEFORE INSERT ON image_tags
         WHEN NEW.filename = 'new.png' BEGIN SELECT RAISE(ABORT, 'injected'); END`);

    const res = await patchMetadata({
      filenames: ["old.png", "new.png"],
      tags: { add: ["After"] },
      favorite: true,
    });
    expect(res.status).toBe(500);
    const body = JSON.stringify(await res.json());
    expect(body).not.toContain("injected");
    expect(body).not.toContain(baseDir);
    expect(metadataRows()).toEqual(before);
  });
});

describe("PATCH /api/tags", () => {
  beforeEach(async () => {
    await patchMetadata({ filenames: ["old.png", "new.png"], tags: { add: ["Old", "Other"] } });
    await patchMetadata({ filenames: ["new.png"], favorite: true });
    await patchMetadata({ filenames: ["video.mp4"], tags: { add: ["Taken"] } });
  });

  test("renames a tag across the gallery", async () => {
    const res = await patchTags({ operation: "rename", from: "Old", to: " New " });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      updated: [
        { filename: "new.png", metadata: { tags: ["New", "Other"], favorite: true } },
        { filename: "old.png", metadata: { tags: ["New", "Other"], favorite: false } },
      ],
    });
  });

  /** Leaves metadata of an image that is no longer in the gallery. */
  const leaveResidual = async (tags: string[]) => {
    addImage("gone.png", 4_000);
    await patchMetadata({ filenames: ["gone.png"], tags: { add: tags } });
    fs.rmSync(path.join(picturesDir, "gone.png"));
  };

  test("rejects renaming onto an existing tag with 409, changing nothing", async () => {
    await leaveResidual(["Old"]);
    const before = metadataRows();
    const res = await patchTags({ operation: "rename", from: "Old", to: "Taken" });
    expect(res.status).toBe(409);
    expect(metadataRows()).toEqual(before);
  });

  test("rolls back a tag change that fails midway, including the discard", async () => {
    await leaveResidual(["Gone"]);
    const before = metadataRows();
    sql(`CREATE TRIGGER fail_on_new BEFORE UPDATE ON image_tags
         WHEN OLD.filename = 'new.png' BEGIN SELECT RAISE(ABORT, 'injected'); END`);
    const res = await patchTags({ operation: "rename", from: "Old", to: "New" });
    expect(res.status).toBe(500);
    expect(metadataRows()).toEqual(before);
  });

  test("ignores metadata left by images no longer in the gallery, and discards it", async () => {
    await leaveResidual(["New"]);
    fs.rmSync(path.join(picturesDir, "video.mp4"));
    const res = await patchTags({ operation: "rename", from: "Old", to: "Taken" });
    expect(res.status).toBe(200);
    expect(metadataRows().images.map((row) => row.filename)).toEqual(["new.png", "old.png"]);
  });

  test("deletes a tag across the gallery, idempotently", async () => {
    const res = await patchTags({ operation: "delete", tag: "Old" });
    expect(res.status).toBe(200);
    expect((await res.json()).updated).toHaveLength(2);
    expect(metadataRows().tags).not.toContainEqual(expect.objectContaining({ tag: "Old" }));
    expect(await (await patchTags({ operation: "delete", tag: "Old" })).json()).toEqual({
      updated: [],
    });
  });

  test.each([
    ["unknown operation", { operation: "merge", tag: "Old" }],
    ["empty tag", { operation: "delete", tag: " " }],
    ["missing to", { operation: "rename", from: "Old" }],
    ["extra field", { operation: "delete", tag: "Old", filenames: ["old.png"] }],
  ])("rejects %s with 400", async (_, body) => {
    expect((await patchTags(body)).status).toBe(400);
  });
});

describe("DELETE /api/images/[filename]", () => {
  test("deletes the image and its metadata", async () => {
    await patchMetadata({ filenames: ["old.png"], tags: { add: ["A"] }, favorite: true });
    await list(); // caches the image information
    const res = await deleteImage("old.png");
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(picturesDir, "old.png"))).toBe(false);
    expect(metadataRows()).toEqual({ images: [], tags: [] });

    // Re-adding the same filename is not served from stale caches or metadata.
    fs.copyFileSync(path.join(baseDir, "secret.png"), path.join(picturesDir, "old.png"));
    fs.utimesSync(path.join(picturesDir, "old.png"), 4_000, 4_000);
    expect((await list())[0]).toEqual({
      filename: "old.png",
      width: 1,
      height: 1,
      metadata: { tags: [], favorite: false },
    });
  });

  test("keeps metadata when the image is not found", async () => {
    await patchMetadata({ filenames: ["old.png"], favorite: true });
    const res = await deleteImage("../secret.png");
    expect(res.status).toBe(404);
    expect(fs.existsSync(path.join(baseDir, "secret.png"))).toBe(true);
    expect(metadataRows().images).toHaveLength(1);
  });

  test("deletes a GIF file", async () => {
    expect((await deleteImage("anim.gif")).status).toBe(200);
    expect(fs.existsSync(path.join(picturesDir, "anim.gif"))).toBe(false);
  });

  test.each([["link.png"], ["dir.png"]])("does not delete %s, which is not an image", async (filename) => {
    expect((await deleteImage(filename)).status).toBe(404);
    expect(fs.lstatSync(path.join(picturesDir, filename))).toBeDefined();
    expect(fs.existsSync(path.join(baseDir, "secret.png"))).toBe(true);
  });

  test("reports a deleted image even when metadata cleanup fails, and cleans up on retry", async () => {
    await patchMetadata({ filenames: ["old.png"], favorite: true });
    sql(`CREATE TRIGGER fail_cleanup BEFORE DELETE ON image_metadata
         BEGIN SELECT RAISE(ABORT, 'injected'); END`);

    const res = await deleteImage("old.png");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ metadataCleanup: "pending" });
    expect(fs.existsSync(path.join(picturesDir, "old.png"))).toBe(false);
    expect(metadataRows().images).toHaveLength(1);
    expect((await list()).map((i: { filename: string }) => i.filename)).not.toContain("old.png");

    sql("DROP TRIGGER fail_cleanup");
    expect((await deleteImage("old.png")).status).toBe(404);
    expect(metadataRows().images).toHaveLength(0);
  });

  test("is serialized with metadata updates", async () => {
    // Whichever runs first, no metadata may survive for the deleted image.
    const [updated, deleted] = await Promise.all([
      patchMetadata({ filenames: ["old.png"], tags: { add: ["A"] } }),
      deleteImage("old.png"),
    ]);
    expect([200, 404]).toContain(updated.status);
    expect(deleted.status).toBe(200);
    expect(metadataRows()).toEqual({ images: [], tags: [] });
  });
});
