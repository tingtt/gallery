import type { GalleryImage } from "../model/image";
import type {
  ImageMetadata,
  ImageMetadataUpdate,
  MetadataChange,
} from "../model/metadata";
import { showsTagPatch, type TagPatch } from "../model/tag";

/**
 * A request to the gallery API that did not succeed.
 *
 * - `rejected`: the server answered that it did not carry out the request.
 * - `unknown`: no answer from the gallery API was read (the connection
 *   failed, or something other than the API answered), so the request may
 *   or may not have been carried out.
 */
export class GalleryApiError extends Error {
  constructor(
    message: string,
    readonly outcome: "rejected" | "unknown"
  ) {
    super(message);
    this.name = "GalleryApiError";
  }
}

/** All images, most recently modified first, with their metadata. */
export async function fetchImages(): Promise<GalleryImage[]> {
  const res = await send("/api/images", { method: "GET" });
  return readJson(
    res,
    (body): body is GalleryImage[] =>
      Array.isArray(body) && body.every(isGalleryImage)
  );
}

/**
 * Applies one change to the metadata of every named image, or to none of
 * them, and resolves with the resulting metadata of those images.
 *
 * An answer that does not give the metadata of exactly the named images has
 * an unknown outcome: the change may have been committed.
 */
export async function updateMetadata(
  filenames: readonly string[],
  change: MetadataChange
): Promise<ImageMetadataUpdate[]> {
  const res = await send("/api/images/metadata", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filenames, ...change }),
  });
  const result = await readJson(
    res,
    (body): body is { updated: ImageMetadataUpdate[] } =>
      isObject(body) &&
      Array.isArray(body.updated) &&
      body.updated.every(isImageMetadataUpdate) &&
      namesExactly(body.updated, filenames)
  );
  return result.updated;
}

/**
 * Renames or deletes a tag on every image in the gallery on the server, which
 * need not be the images this client knows, and resolves with the resulting
 * metadata of the images that had the tag (possibly none).
 *
 * An answer that names an image twice, or gives metadata that does not show
 * the patch applied, has an unknown outcome. A rename to a tag that already
 * exists is rejected.
 */
export async function patchTags(
  patch: TagPatch
): Promise<ImageMetadataUpdate[]> {
  const res = await send("/api/tags", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  const result = await readJson(
    res,
    (body): body is { updated: ImageMetadataUpdate[] } =>
      isObject(body) &&
      Array.isArray(body.updated) &&
      body.updated.every(isImageMetadataUpdate) &&
      namesOnce(body.updated) &&
      body.updated.every((update) => showsTagPatch(update.metadata.tags, patch))
  );
  return result.updated;
}

/**
 * Deletes the image.
 *
 * Resolves once the image itself is deleted, even when the server reports
 * that discarding its metadata is still pending. Only a 200 with no body or
 * with `{ metadataCleanup: "pending" }` tells that; any other answer (e.g. a
 * sign-in page) has an unknown outcome.
 */
export async function deleteImage(filename: string): Promise<void> {
  const res = await send(`/api/images/${encodeURIComponent(filename)}`, {
    method: "DELETE",
  });
  const text = res.status == 200 ? await res.text().catch(() => undefined) : undefined;
  if (text === "") {
    return;
  }
  const body = parseJson(text);
  if (
    isObject(body) &&
    Object.keys(body).length == 1 &&
    body.metadataCleanup === "pending"
  ) {
    return;
  }
  throw unexpectedResponse();
}

async function send(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch {
    throw new GalleryApiError("Could not reach the server", "unknown");
  }
  // The gallery API never redirects; a redirected answer came from something
  // else (e.g. a sign-in page), whatever its status or body.
  if (res.redirected) {
    throw unexpectedResponse();
  }
  if (res.ok) {
    return res;
  }
  // The gallery API explains every failure it decides on with `{ error }`;
  // any other answer (e.g. from a proxy) does not tell what happened.
  const body: unknown = await res.json().catch(() => undefined);
  if (isObject(body) && typeof body.error === "string") {
    throw new GalleryApiError(body.error, "rejected");
  }
  throw new GalleryApiError(
    `The server responded with ${res.status}`,
    "unknown"
  );
}

async function readJson<T>(
  res: Response,
  isExpected: (body: unknown) => body is T
): Promise<T> {
  const body: unknown = await res.json().catch(() => undefined);
  if (!isExpected(body)) {
    throw unexpectedResponse();
  }
  return body;
}

const unexpectedResponse = () =>
  new GalleryApiError("The server returned an unexpected response", "unknown");

const parseJson = (text: string | undefined): unknown => {
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
};

const isGalleryImage = (value: unknown): value is GalleryImage =>
  isObject(value) &&
  isFilename(value.filename) &&
  isOptionalSize(value.width) &&
  isOptionalSize(value.height) &&
  isImageMetadata(value.metadata);

const isImageMetadataUpdate = (value: unknown): value is ImageMetadataUpdate =>
  isObject(value) &&
  isFilename(value.filename) &&
  isImageMetadata(value.metadata);

const isImageMetadata = (value: unknown): value is ImageMetadata =>
  isObject(value) &&
  Array.isArray(value.tags) &&
  value.tags.every((tag) => typeof tag == "string") &&
  typeof value.favorite == "boolean";

const isFilename = (value: unknown): value is string =>
  typeof value == "string" && value != "";

const isOptionalSize = (value: unknown): boolean =>
  value === undefined || (typeof value == "number" && Number.isFinite(value));

/** Whether the updates name each of the filenames once, and nothing else. */
const namesExactly = (
  updates: readonly ImageMetadataUpdate[],
  filenames: readonly string[]
): boolean => {
  const requested = new Set(filenames);
  const updated = new Set(updates.map((update) => update.filename));
  return (
    namesOnce(updates) &&
    updated.size == requested.size &&
    Array.from(requested).every((filename) => updated.has(filename))
  );
};

/** Whether the updates name no image twice. */
const namesOnce = (updates: readonly ImageMetadataUpdate[]): boolean =>
  new Set(updates.map((update) => update.filename)).size == updates.length;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
