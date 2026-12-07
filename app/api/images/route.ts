import { NextResponse } from "next/server";
import type { GalleryImage } from "@/features/gallery/model/image";
import { galleryImageStore } from "@/features/gallery/server/image-store";
import { galleryMetadataStore } from "@/features/gallery/server/metadata-store";

export const dynamic = "force-dynamic";

/** All images, most recently modified first, with their metadata. */
export function GET() {
  try {
    const images = galleryImageStore().list();
    const metadata = galleryMetadataStore().metadataOf(
      images.map((image) => image.filename)
    );
    const galleryImages = images.map(
      (image): GalleryImage => ({
        ...image,
        metadata: metadata.get(image.filename)!,
      })
    );
    return NextResponse.json(galleryImages, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Failed to list images", error);
    return NextResponse.json(
      { error: "Failed to list images" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
