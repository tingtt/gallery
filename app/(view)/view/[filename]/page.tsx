import ImageViewer from "@/features/gallery/components/ImageViewer";

export default function View({
  params,
}: {
  params: { filename: string };
}): JSX.Element {
  return <ImageViewer filename={decodeSegment(params.filename)} />;
}

/** Next.js 14 passes a page its dynamic segment still percent-encoded. */
const decodeSegment = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};
