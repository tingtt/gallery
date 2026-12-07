import GalleryDataProvider from "./GalleryDataProvider";

/** Provides everything the gallery pages share, through its own providers. */
export default function GalleryProvider({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <GalleryDataProvider>{children}</GalleryDataProvider>;
}
