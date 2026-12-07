import GalleryGrid from "@/features/gallery/components/GalleryGrid";
import GalleryToolbar from "@/features/gallery/components/GalleryToolbar";

export default function Gallery(): JSX.Element {
  return (
    <>
      <GalleryToolbar />
      <GalleryGrid />
    </>
  );
}
