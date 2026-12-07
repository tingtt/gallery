import type { GalleryImage } from "../model/image";
import type {
  ImageMetadataUpdate,
  MetadataChange,
  MetadataUpdateResult,
} from "../model/metadata";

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
  return readJson<GalleryImage[]>(res, Array.isArray);
}

/**
 * Applies one change to the metadata of every named image, or to none of
 * them, and resolves with the resulting metadata of those images.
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
  const result = await readJson<MetadataUpdateResult>(
    res,
    (body) => isObject(body) && Array.isArray(body.updated)
  );
  return result.updated;
}

/**
 * Deletes the image.
 *
 * Resolves once the image itself is deleted, even when the server reports
 * that discarding its metadata is still pending.
 */
export async function deleteImage(filename: string): Promise<void> {
  await send(`/api/images/${encodeURIComponent(filename)}`, {
    method: "DELETE",
  });
}

async function send(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch {
    throw new GalleryApiError("Could not reach the server", "unknown");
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
  isExpected: (body: unknown) => boolean
): Promise<T> {
  const body: unknown = await res.json().catch(() => undefined);
  if (!isExpected(body)) {
    throw new GalleryApiError("The server returned an unexpected response", "unknown");
  }
  return body as T;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
