import type { ImageMetadata } from "./metadata";

/** An image file in the gallery, described by what the file itself provides. */
export interface Image {
  filename: string;
  width?: number;
  height?: number;
}

/** An image together with the metadata the user has assigned to it. */
export interface GalleryImage extends Image {
  metadata: ImageMetadata;
}
