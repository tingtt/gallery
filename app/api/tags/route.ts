import { NextRequest, NextResponse } from "next/server";
import type { MetadataUpdateResult } from "@/features/gallery/model/metadata";
import { normalizeTag, type TagPatch } from "@/features/gallery/model/tag";
import { galleryImageStore } from "@/features/gallery/server/image-store";
import { galleryMetadataStore } from "@/features/gallery/server/metadata-store";
import { runGalleryMutation } from "@/features/gallery/server/mutation-lock";

export const dynamic = "force-dynamic";

/**
 * Renames or deletes a tag on every image in the gallery, atomically.
 *
 * Responds with the resulting metadata of the images that had the tag.
 * Metadata of images no longer in the gallery neither causes a rename
 * conflict nor survives a successful change.
 */
export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => undefined);
  const patch = parseTagPatch(body);
  if (typeof patch === "string") {
    return errorResponse(400, patch);
  }

  try {
    return runGalleryMutation(() => {
      const metadata = galleryMetadataStore();
      const gallery = galleryImageStore().filenames();
      if (patch.operation === "delete") {
        return resultResponse(metadata.deleteTag(patch.tag, gallery));
      }
      const rename = metadata.renameTag(patch.from, patch.to, gallery);
      if (rename.status === "conflict") {
        return errorResponse(409, `Tag already exists: ${patch.to}`);
      }
      return resultResponse(rename.result);
    });
  } catch (error) {
    console.error("Failed to update tags", error);
    return errorResponse(500, "Failed to update tags");
  }
}

/** Returns the reason when the body is not a valid `TagPatch`. */
function parseTagPatch(body: unknown): TagPatch | string {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return "The request body must be a JSON object";
  }
  const fields = body as Record<string, unknown>;
  const tag = (key: string) =>
    typeof fields[key] === "string" ? normalizeTag(fields[key]) : undefined;
  const hasOnly = (...keys: string[]) =>
    Object.keys(fields).every((key) => keys.includes(key));

  switch (fields.operation) {
    case "rename": {
      const from = tag("from");
      const to = tag("to");
      if (!hasOnly("operation", "from", "to")) {
        return "rename accepts only from and to";
      }
      if (from === undefined || to === undefined) {
        return "from and to must be non-empty tags";
      }
      return { operation: "rename", from, to };
    }
    case "delete": {
      const deleted = tag("tag");
      if (!hasOnly("operation", "tag")) {
        return "delete accepts only tag";
      }
      if (deleted === undefined) {
        return "tag must be a non-empty tag";
      }
      return { operation: "delete", tag: deleted };
    }
    default:
      return 'operation must be "rename" or "delete"';
  }
}

const resultResponse = (result: MetadataUpdateResult) =>
  NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });

const errorResponse = (status: number, error: string) =>
  NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } }
  );
