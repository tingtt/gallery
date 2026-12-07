import { NextRequest, NextResponse } from "next/server";
import {
  validateMetadataChange,
  type MetadataChange,
} from "@/features/gallery/model/metadata";
import { galleryImageStore } from "@/features/gallery/server/image-store";
import { galleryMetadataStore } from "@/features/gallery/server/metadata-store";
import { runGalleryMutation } from "@/features/gallery/server/mutation-lock";

export const dynamic = "force-dynamic";

interface MetadataUpdateRequest extends MetadataChange {
  filenames: string[];
}

/**
 * Applies one metadata change to every named image, or to none of them.
 *
 * Responds with the resulting metadata of every named image once the change
 * is committed.
 */
export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => undefined);
  const parsed = parseRequest(body);
  if (typeof parsed === "string") {
    return errorResponse(400, parsed);
  }
  const validation = validateMetadataChange(parsed);
  if (!validation.valid) {
    return errorResponse(400, validation.reason);
  }
  const filenames = Array.from(new Set(parsed.filenames));

  try {
    return runGalleryMutation(() => {
      const images = galleryImageStore();
      const missing = filenames.filter((filename) => !images.has(filename));
      if (missing.length > 0) {
        return errorResponse(404, `Image not found: ${missing.join(", ")}`);
      }
      const result = galleryMetadataStore().update(filenames, validation.change);
      return NextResponse.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
    });
  } catch (error) {
    console.error("Failed to update metadata", error);
    return errorResponse(500, "Failed to update metadata");
  }
}

/** Returns the reason when the body is not a `MetadataUpdateRequest`. */
function parseRequest(body: unknown): MetadataUpdateRequest | string {
  if (!isObject(body)) {
    return "The request body must be a JSON object";
  }
  const unknownKey = Object.keys(body).find(
    (key) => !["filenames", "tags", "favorite"].includes(key)
  );
  if (unknownKey !== undefined) {
    return `Unknown field: ${unknownKey}`;
  }
  const { filenames, tags, favorite } = body;
  if (!isStringArray(filenames) || filenames.length === 0) {
    return "filenames must be a non-empty array of strings";
  }
  if (favorite !== undefined && typeof favorite !== "boolean") {
    return "favorite must be a boolean";
  }
  if (tags === undefined) {
    return { filenames, favorite };
  }
  if (!isObject(tags)) {
    return "tags must be an object";
  }
  const unknownTagKey = Object.keys(tags).find(
    (key) => !["add", "remove"].includes(key)
  );
  if (unknownTagKey !== undefined) {
    return `Unknown field: tags.${unknownTagKey}`;
  }
  const { add, remove } = tags;
  if (
    (add !== undefined && !isStringArray(add)) ||
    (remove !== undefined && !isStringArray(remove))
  ) {
    return "tags.add and tags.remove must be arrays of strings";
  }
  return { filenames, tags: { add, remove }, favorite };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const errorResponse = (status: number, error: string) =>
  NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } }
  );
