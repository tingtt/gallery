import { NextRequest, NextResponse } from "next/server";
import { galleryImageStore } from "@/features/gallery/server/image-store";
import { galleryMetadataStore } from "@/features/gallery/server/metadata-store";
import { runGalleryMutation } from "@/features/gallery/server/mutation-lock";

export const dynamic = "force-dynamic";

export async function GET(
  _: NextRequest,
  { params: { filename } }: { params: { filename: string } }
) {
  const notFound = () =>
    new NextResponse("Image not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  try {
    const image = galleryImageStore().read(filename);
    if (image === undefined) {
      return notFound();
    }
    return new NextResponse(image.content, {
      status: 200,
      headers: {
        // Only the browser may cache (the app is behind oauth2rbac); the short
        // lifetime bounds how long a deleted image or logged-out session can
        // still be shown from the cache.
        "Cache-Control": "private, max-age=300",
        "Content-Type": image.contentType,
      },
    });
  } catch (error) {
    return notFound();
  }
}

/**
 * Deletes the image, then its metadata.
 *
 * The image file decides whether the image exists, so a failure to discard
 * the metadata does not fail the deletion: the remaining metadata belongs to
 * no image and is discarded again by a later deletion or tag change.
 */
export async function DELETE(
  _: NextRequest,
  { params: { filename } }: { params: { filename: string } }
) {
  try {
    return runGalleryMutation(() => {
      const deletion = galleryImageStore().delete(filename);
      try {
        galleryMetadataStore().discard(filename);
      } catch (error) {
        console.error(`Failed to discard metadata of ${filename}`, error);
        if (deletion === "deleted") {
          return NextResponse.json({ metadataCleanup: "pending" });
        }
      }
      return deletion === "deleted"
        ? new NextResponse(null, { status: 200 })
        : NextResponse.json({ error: "Image not found" }, { status: 404 });
    });
  } catch (error) {
    console.error(`Failed to delete ${filename}`, error);
    return NextResponse.json(
      { error: "Failed to delete the image" },
      { status: 500 }
    );
  }
}
