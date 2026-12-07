import { Suspense } from "react";
import GalleryBrowsingProvider from "./GalleryBrowsingProvider";
import GalleryDataProvider from "./GalleryDataProvider";

/**
 * Provides everything the gallery pages share, through its own providers.
 *
 * Browsing reads the URL query, which a page prerendered at build time does
 * not have; the Suspense boundary lets such a page render it on the client.
 */
export default function GalleryProvider({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <GalleryDataProvider>
      <Suspense>
        <GalleryBrowsingProvider>{children}</GalleryBrowsingProvider>
      </Suspense>
    </GalleryDataProvider>
  );
}
