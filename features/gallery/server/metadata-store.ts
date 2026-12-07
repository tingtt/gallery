import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import env from "@/constants/env";
import {
  UNANNOTATED_METADATA,
  type ImageMetadata,
  type MetadataChange,
  type MetadataUpdateResult,
} from "@/features/gallery/model/metadata";

const SCHEMA_VERSION = 1;

const SCHEMA = `
CREATE TABLE image_metadata (
    filename TEXT PRIMARY KEY NOT NULL,
    favorite INTEGER NOT NULL DEFAULT 0
        CHECK (favorite IN (0, 1))
);

CREATE TABLE image_tags (
    filename TEXT NOT NULL,
    tag TEXT NOT NULL,
    PRIMARY KEY (filename, tag),
    FOREIGN KEY (filename)
        REFERENCES image_metadata(filename)
        ON DELETE CASCADE
);

CREATE INDEX idx_image_tags_tag
ON image_tags(tag);
`;

export type TagRename =
  | { status: "renamed"; result: MetadataUpdateResult }
  /** Another tag already has the new name; tags are never merged. */
  | { status: "conflict" };

/**
 * The metadata users assign to images, keyed by filename.
 *
 * It does not know which images exist: callers name the images, and metadata
 * of images outside the gallery is only ever discarded. Every write is atomic.
 *
 * The database is opened, and its schema created, on first use.
 */
export class MetadataStore {
  private connection?: DatabaseSync;

  constructor(private readonly databasePath: string) {}

  /** Metadata of each image; an unannotated image has `UNANNOTATED_METADATA`. */
  metadataOf(filenames: readonly string[]): Map<string, ImageMetadata> {
    return readMetadata(this.database(), filenames);
  }

  /** Applies a validated change to every image, or to none. */
  update(
    filenames: readonly string[],
    change: MetadataChange
  ): MetadataUpdateResult {
    return this.transaction((db) => {
      const annotate = db.prepare(
        "INSERT INTO image_metadata (filename) VALUES (?) ON CONFLICT DO NOTHING"
      );
      const setFavorite = db.prepare(
        "UPDATE image_metadata SET favorite = ? WHERE filename = ?"
      );
      const addTag = db.prepare(
        "INSERT INTO image_tags (filename, tag) VALUES (?, ?) ON CONFLICT DO NOTHING"
      );
      const removeTag = db.prepare(
        "DELETE FROM image_tags WHERE filename = ? AND tag = ?"
      );
      for (const filename of filenames) {
        annotate.run(filename);
        if (change.favorite !== undefined) {
          setFavorite.run(change.favorite ? 1 : 0, filename);
        }
        for (const tag of change.tags?.add ?? []) {
          addTag.run(filename, tag);
        }
        for (const tag of change.tags?.remove ?? []) {
          removeTag.run(filename, tag);
        }
      }
      return updateResult(db, filenames);
    });
  }

  /**
   * Renames a tag on every image in `gallery`, the filenames of the images in
   * the gallery.
   *
   * Metadata of other images is discarded in the same transaction, unless
   * the rename conflicts: then nothing changes.
   */
  renameTag(from: string, to: string, gallery: readonly string[]): TagRename {
    return this.transaction((db) => {
      const filenames = filenamesTagged(db, from, gallery);
      if (
        from !== to &&
        filenames.length > 0 &&
        filenamesTagged(db, to, gallery).length > 0
      ) {
        return { status: "conflict" };
      }
      discardAllExcept(db, gallery);
      if (from !== to) {
        db.prepare("UPDATE image_tags SET tag = ? WHERE tag = ?").run(to, from);
      }
      return { status: "renamed", result: updateResult(db, filenames) };
    });
  }

  /**
   * Deletes a tag from every image in `gallery`, the filenames of the images
   * in the gallery, and discards the metadata of other images atomically.
   */
  deleteTag(tag: string, gallery: readonly string[]): MetadataUpdateResult {
    return this.transaction((db) => {
      const filenames = filenamesTagged(db, tag, gallery);
      discardAllExcept(db, gallery);
      db.prepare("DELETE FROM image_tags WHERE tag = ?").run(tag);
      return updateResult(db, filenames);
    });
  }

  /** Discards the metadata of an image that is no longer in the gallery. */
  discard(filename: string): void {
    this.database()
      .prepare("DELETE FROM image_metadata WHERE filename = ?")
      .run(filename);
  }

  close(): void {
    this.connection?.close();
    this.connection = undefined;
  }

  private database(): DatabaseSync {
    if (this.connection !== undefined) {
      return this.connection;
    }
    const db = new DatabaseSync(this.databasePath);
    try {
      db.exec("PRAGMA foreign_keys = ON");
      if (pragma(db, "foreign_keys") !== 1) {
        throw new Error("SQLite foreign key constraints are not available");
      }
      migrate(db);
    } catch (error) {
      db.close();
      throw error;
    }
    return (this.connection = db);
  }

  private transaction<T>(work: (db: DatabaseSync) => T): T {
    const db = this.database();
    try {
      return runInTransaction(db, () => work(db));
    } catch (error) {
      if (db.isTransaction) {
        // The rollback failed; closing the connection discards the
        // transaction, and the next access reconnects.
        this.close();
      }
      throw error;
    }
  }
}

/**
 * Runs `work` between `BEGIN IMMEDIATE` and `COMMIT`, rolling back when it
 * throws. `work` must be synchronous so that nothing interleaves with it.
 */
function runInTransaction<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) {
    throw new Error("Metadata transactions cannot be nested");
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) {
      try {
        db.exec("ROLLBACK");
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          "Failed to roll back a metadata transaction"
        );
      }
    }
    throw error;
  }
}

function migrate(db: DatabaseSync): void {
  const version = pragma(db, "user_version");
  if (version === SCHEMA_VERSION) {
    return;
  }
  if (version !== 0) {
    throw new Error(`Unsupported metadata schema version: ${version}`);
  }
  runInTransaction(db, () => {
    // Another connection may have initialized the schema meanwhile.
    if (pragma(db, "user_version") === SCHEMA_VERSION) {
      return;
    }
    db.exec(SCHEMA);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
}

function pragma(db: DatabaseSync, name: string): unknown {
  const row = db.prepare(`PRAGMA ${name}`).get();
  return row?.[name];
}

/** The filenames among `filenames` whose image has `tag`. */
function filenamesTagged(
  db: DatabaseSync,
  tag: string,
  filenames: readonly string[]
): string[] {
  return db
    .prepare(
      "SELECT filename FROM image_tags WHERE tag = ? AND filename IN (SELECT value FROM json_each(?)) ORDER BY filename"
    )
    .all(tag, JSON.stringify(filenames))
    .map((row) => row.filename as string);
}

function discardAllExcept(db: DatabaseSync, filenames: readonly string[]): void {
  db.prepare(
    "DELETE FROM image_metadata WHERE filename NOT IN (SELECT value FROM json_each(?))"
  ).run(JSON.stringify(filenames));
}

function updateResult(
  db: DatabaseSync,
  filenames: readonly string[]
): MetadataUpdateResult {
  const metadata = readMetadata(db, filenames);
  return {
    updated: filenames.map((filename) => ({
      filename,
      metadata: metadata.get(filename)!,
    })),
  };
}

function readMetadata(
  db: DatabaseSync,
  filenames: readonly string[]
): Map<string, ImageMetadata> {
  const targets = JSON.stringify(filenames);
  const favorites = new Map(
    db
      .prepare(
        "SELECT filename, favorite FROM image_metadata WHERE filename IN (SELECT value FROM json_each(?))"
      )
      .all(targets)
      .map((row) => [row.filename as string, row.favorite === 1])
  );
  const tags = new Map<string, string[]>();
  for (const row of db
    .prepare(
      "SELECT filename, tag FROM image_tags WHERE filename IN (SELECT value FROM json_each(?)) ORDER BY rowid"
    )
    .all(targets)) {
    const filename = row.filename as string;
    const imageTags = tags.get(filename) ?? [];
    imageTags.push(row.tag as string);
    tags.set(filename, imageTags);
  }

  return new Map(
    filenames.map((filename): [string, ImageMetadata] => [
      filename,
      favorites.has(filename)
        ? { tags: tags.get(filename) ?? [], favorite: favorites.get(filename)! }
        : UNANNOTATED_METADATA,
    ])
  );
}

const SHARED_STORE = Symbol.for("tingtt.gallery.metadata-store");

/**
 * The store of `metadata.sqlite3` in the persistent data directory.
 *
 * Shared through `globalThis` so that every route bundle in the process uses
 * one connection.
 */
export function galleryMetadataStore(): MetadataStore {
  const registry = globalThis as { [SHARED_STORE]?: MetadataStore };
  return (registry[SHARED_STORE] ??= new MetadataStore(
    path.join(env.PERSISTENT_DATA_BASEDIR, "metadata.sqlite3")
  ));
}
