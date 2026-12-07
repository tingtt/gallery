import ImageViewer from "@/features/gallery/components/ImageViewer";

export default function View({
  params: { filename },
}: {
  params: { filename: string };
}): JSX.Element {
  return <ImageViewer filename={filename} />;
}
