# Gallery

Photo gallery.

## Usage

### Running with Docker Compose

```yaml
services:
  gallery:
    image: tingtt/gallery:v2.0.0
    ports:
      - "3000:3000"
    volumes:
      - img_data:/var/lib/tingtt_gallery
    restart: always

volumes:
  img_data:
```

### Tags and favorites

- **Favorites**: ★ on an image (in the list or on its page) marks it as a favorite.
- **Tags**: on an image's page, or for several images in selection mode, open the tag editor to add a tag (type a new name and press Enter) or toggle existing ones. Tags are case-sensitive.
- **Filtering**: `# Tags` in the list header picks tags to browse, combined with *All (AND)* or *Any (OR)*, and can include *Untagged* images; ★ *Favorites* shows favorites only. The filter is kept in the URL (e.g. `/?tag=Nature&tag=Landscape&favorite=true`), so it can be bookmarked and survives moving between the list and image pages.
- **Selection mode**: *Select* in the list header lets you pick images and add/remove favorites or edit their tags together. The filter cannot be changed while selecting.
- **Managing tags**: `# Tags` → *Manage tags* lists every tag with the number of images that have it. *Rename* changes a tag on every image (renaming onto another existing tag is refused; tags are not merged). *Delete* removes the tag from every image after a confirmation; the images themselves are kept. A filter naming the tag follows the rename or delete.

## Data directory structure

```
/var/lib/tingtt_gallery (default mount path)
├── metadata.sqlite3
└── Pictures
    ├── 01234de9-c2cd-11ed-b48a-0242ac1c0002.jpg
    ├── 02697f11-696f-11ef-a323-ee101a9bd2b5.png
    ├── 02ab0705-a733-11ed-b6a3-0242ac1c0002.jpg
    ├── 03566db6-d28e-11ee-ab45-1e4757330f41.jpg
    ├── 0395f8a4-f1f3-11ee-8948-52eddf93fa72.jpg
    ├── 049e622b-42de-11ef-a323-ee101a9bd2b5.jpg
```

- `Pictures/` holds the images; an image exists in the gallery exactly when its file exists there.
- `metadata.sqlite3` holds the tags and favorites of the images. It is created on first use next to `Pictures/`, so the existing volume persists it; no additional volume is needed.
- Existing images need no migration: an image without stored metadata has no tags and is not a favorite.
- The gallery assumes a single container (a single server process) using the data directory.
