import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { MetadataStore } from "./metadata-store";

let dir: string;
let dbPath: string;
let store: MetadataStore;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "gallery-metadata-"));
  dbPath = path.join(dir, "metadata.sqlite3");
  store = new MetadataStore(dbPath);
});

afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const metadata = (filename: string) => store.metadataOf([filename]).get(filename);

/** Runs SQL through a connection independent of the store. */
const sql = (statement: string) => {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(statement);
  } finally {
    db.close();
  }
};

const rowCount = (table: string) => {
  const db = new DatabaseSync(dbPath);
  try {
    return db.prepare(`SELECT count(*) AS n FROM ${table}`).get()!.n;
  } finally {
    db.close();
  }
};

describe("persistence", () => {
  test("initializes the schema and keeps metadata across reconnection", () => {
    store.update(["a.jpg"], { tags: { add: ["Nature"] }, favorite: true });
    store.close();

    const reopened = new MetadataStore(dbPath);
    expect(reopened.metadataOf(["a.jpg"]).get("a.jpg")).toEqual({
      tags: ["Nature"],
      favorite: true,
    });
    reopened.close();

    const db = new DatabaseSync(dbPath);
    expect(db.prepare("PRAGMA user_version").get()!.user_version).toBe(1);
    db.close();
  });

  test("does not touch the database file until first use", () => {
    expect(fs.existsSync(dbPath)).toBe(false);
  });

  test("refuses a newer schema version without changing it", () => {
    sql("PRAGMA user_version = 2");
    expect(() => metadata("a.jpg")).toThrow("Unsupported metadata schema version");
    const db = new DatabaseSync(dbPath);
    expect(db.prepare("PRAGMA user_version").get()!.user_version).toBe(2);
    db.close();
  });

  test("does not overwrite unversioned existing tables", () => {
    sql("CREATE TABLE image_metadata (filename TEXT)");
    expect(() => metadata("a.jpg")).toThrow();
    const db = new DatabaseSync(dbPath);
    expect(db.prepare("PRAGMA user_version").get()!.user_version).toBe(0);
    expect(
      db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name = 'image_tags'").get()!.n
    ).toBe(0);
    db.close();
  });
});

describe("update", () => {
  test("unannotated images have no tags and are not favorites", () => {
    expect(metadata("a.jpg")).toEqual({ tags: [], favorite: false });
  });

  test("changes only the requested metadata of the requested images", () => {
    store.update(["a.jpg", "b.jpg"], { tags: { add: ["Keep", "Old"] }, favorite: true });
    const result = store.update(["a.jpg"], { tags: { add: ["New"], remove: ["Old"] } });

    expect(result).toEqual({
      updated: [{ filename: "a.jpg", metadata: { tags: ["Keep", "New"], favorite: true } }],
    });
    expect(metadata("b.jpg")).toEqual({ tags: ["Keep", "Old"], favorite: true });

    store.update(["a.jpg"], { favorite: false });
    expect(metadata("a.jpg")).toEqual({ tags: ["Keep", "New"], favorite: false });
  });

  test("treats tags case-sensitively and repeated changes idempotently", () => {
    store.update(["a.jpg"], { tags: { add: ["Nature", "nature"] } });
    const result = store.update(["a.jpg", "b.jpg"], {
      tags: { add: ["Nature"], remove: ["Missing"] },
    });
    expect(result.updated).toEqual([
      { filename: "a.jpg", metadata: { tags: ["Nature", "nature"], favorite: false } },
      { filename: "b.jpg", metadata: { tags: ["Nature"], favorite: false } },
    ]);
  });

  test("rolls back every image when a write fails midway", () => {
    store.update(["a.jpg"], { tags: { add: ["Before"] } });
    sql(`CREATE TRIGGER fail_on_b BEFORE INSERT ON image_tags
         WHEN NEW.filename = 'b.jpg' BEGIN SELECT RAISE(ABORT, 'injected'); END`);

    expect(() =>
      store.update(["a.jpg", "b.jpg"], { tags: { add: ["After"] }, favorite: true })
    ).toThrow("injected");

    expect(metadata("a.jpg")).toEqual({ tags: ["Before"], favorite: false });
    expect(rowCount("image_metadata")).toBe(1);
    expect(rowCount("image_tags")).toBe(1);
    // The store stays usable after the rollback.
    expect(store.update(["a.jpg"], { favorite: true }).updated[0].metadata.favorite).toBe(true);
  });
});

describe("tags", () => {
  const gallery = ["a.jpg", "b.jpg", "c.jpg"];

  beforeEach(() => {
    store.update(["a.jpg", "b.jpg"], { tags: { add: ["Old", "Other"] } });
    store.update(["a.jpg"], { favorite: true });
    store.update(["c.jpg"], { tags: { add: ["Taken"] } });
  });

  /** Leaves metadata of an image that is no longer in the gallery. */
  const leaveResidual = (tags: string[]) =>
    store.update(["gone.jpg"], { tags: { add: tags }, favorite: true });

  test("renames a tag on every image, keeping other metadata", () => {
    expect(store.renameTag("Old", "New", gallery)).toEqual({
      status: "renamed",
      result: {
        updated: [
          { filename: "a.jpg", metadata: { tags: ["New", "Other"], favorite: true } },
          { filename: "b.jpg", metadata: { tags: ["New", "Other"], favorite: false } },
        ],
      },
    });
    expect(metadata("c.jpg")).toEqual({ tags: ["Taken"], favorite: false });
  });

  test("refuses to merge into an existing tag, changing nothing", () => {
    leaveResidual(["Old"]);
    const before = { tags: rowCount("image_tags"), images: rowCount("image_metadata") };
    expect(store.renameTag("Old", "Taken", gallery)).toEqual({ status: "conflict" });
    expect(metadata("a.jpg")).toEqual({ tags: ["Old", "Other"], favorite: true });
    expect(metadata("gone.jpg")).toEqual({ tags: ["Old"], favorite: true });
    expect({ tags: rowCount("image_tags"), images: rowCount("image_metadata") }).toEqual(before);
  });

  test("treats renaming to the same name and renaming a missing tag as no change", () => {
    const same = store.renameTag("Old", "Old", gallery);
    expect(same.status === "renamed" && same.result.updated.map((u) => u.filename)).toEqual([
      "a.jpg",
      "b.jpg",
    ]);
    expect(store.renameTag("Missing", "Taken", gallery)).toEqual({
      status: "renamed",
      result: { updated: [] },
    });
  });

  test("rolls back a rename that fails midway, including the discard", () => {
    leaveResidual(["Gone"]);
    sql(`CREATE TRIGGER fail_on_b BEFORE UPDATE ON image_tags
         WHEN OLD.filename = 'b.jpg' BEGIN SELECT RAISE(ABORT, 'injected'); END`);
    expect(() => store.renameTag("Old", "New", gallery)).toThrow("injected");
    expect(metadata("a.jpg")).toEqual({ tags: ["Old", "Other"], favorite: true });
    expect(metadata("gone.jpg")).toEqual({ tags: ["Gone"], favorite: true });
  });

  test("deletes a tag on every image, idempotently", () => {
    expect(store.deleteTag("Old", gallery).updated).toEqual([
      { filename: "a.jpg", metadata: { tags: ["Other"], favorite: true } },
      { filename: "b.jpg", metadata: { tags: ["Other"], favorite: false } },
    ]);
    expect(store.deleteTag("Old", gallery)).toEqual({ updated: [] });
  });

  test("rolls back a deletion that fails midway, including the discard", () => {
    leaveResidual(["Gone"]);
    sql(`CREATE TRIGGER fail_on_b BEFORE DELETE ON image_tags
         WHEN OLD.filename = 'b.jpg' BEGIN SELECT RAISE(ABORT, 'injected'); END`);
    expect(() => store.deleteTag("Old", gallery)).toThrow("injected");
    expect(metadata("a.jpg")).toEqual({ tags: ["Old", "Other"], favorite: true });
    expect(metadata("gone.jpg")).toEqual({ tags: ["Gone"], favorite: true });
  });

  test("metadata outside the gallery neither conflicts nor survives a tag change", () => {
    leaveResidual(["New"]);
    const renamed = store.renameTag("Old", "New", gallery);
    expect(renamed.status === "renamed" && renamed.result.updated.map((u) => u.filename)).toEqual([
      "a.jpg",
      "b.jpg",
    ]);
    expect(metadata("gone.jpg")).toEqual({ tags: [], favorite: false });

    leaveResidual(["Other"]);
    expect(store.deleteTag("Other", gallery).updated.map((u) => u.filename)).toEqual([
      "a.jpg",
      "b.jpg",
    ]);
    expect(metadata("gone.jpg")).toEqual({ tags: [], favorite: false });
  });

  test("discards the metadata of one image", () => {
    store.discard("a.jpg");
    expect(metadata("a.jpg")).toEqual({ tags: [], favorite: false });
    expect(rowCount("image_tags")).toBe(3);
  });
});
