import clsx from "clsx";
import Link from "next/link";
import GalleryProvider from "@/features/gallery/client/providers/GalleryProvider";
import UnconfirmedGalleryAlert from "@/features/gallery/components/UnconfirmedGalleryAlert";

export default function Layout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <GalleryProvider>
      <Link
        href="/upload"
        className={clsx(
          ["fixed", "bottom-4", "right-4"],
          ["btn", "btn-circle", "btn-ghost", "z-10"]
        )}
      >
        ↑
      </Link>
      <UnconfirmedGalleryAlert />
      <>{children}</>
    </GalleryProvider>
  );
}
