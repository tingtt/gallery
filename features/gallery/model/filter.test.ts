import { describe, expect, test } from "bun:test";
import type { GalleryImage } from "./image";
import {
  filterImages,
  findAdjacentImages,
  findReturnImage,
  isFiltering,
  matchesFilter,
  NO_FILTER,
  withTagPatch,
  type GalleryFilter,
} from "./filter";

const image = (
  filename: string,
  tags: string[] = [],
  favorite = false
): GalleryImage => ({ filename, metadata: { tags, favorite } });

const filter = (f: Partial<GalleryFilter>): GalleryFilter => ({
  ...NO_FILTER,
  ...f,
});

const names = (images: readonly GalleryImage[]) =>
  images.map((v) => v.filename);

const images = [
  image("nature-landscape", ["Nature", "Landscape"], true),
  image("untagged-fav", [], true),
  image("nature", ["Nature"]),
  image("landscape", ["Landscape"]),
  image("untagged"),
  image("lower-nature", ["nature"], true),
  image("city", ["City"], true),
];

describe("filterImages", () => {
  test("keeps every image without conditions", () => {
    expect(isFiltering(NO_FILTER)).toBe(false);
    expect(names(filterImages(images, NO_FILTER))).toEqual(names(images));
  });

  test("keeps the favorites only", () => {
    expect(names(filterImages(images, filter({ favoriteOnly: true })))).toEqual(
      ["nature-landscape", "untagged-fav", "lower-nature", "city"]
    );
  });

  test("requires all named tags with AND", () => {
    const f = filter({ tags: ["Nature", "Landscape"], tagMatch: "and" });
    expect(names(filterImages(images, f))).toEqual(["nature-landscape"]);
  });

  test("requires any named tag with OR", () => {
    const f = filter({ tags: ["Landscape", "Nature"], tagMatch: "or" });
    expect(names(filterImages(images, f))).toEqual([
      "nature-landscape",
      "nature",
      "landscape",
    ]);
  });

  test("keeps images without tags with Untagged only", () => {
    expect(
      names(filterImages(images, filter({ includeUntagged: true })))
    ).toEqual(["untagged-fav", "untagged"]);
  });

  test("adds untagged images to the named tags, with AND or OR", () => {
    const and = filter({
      tags: ["Nature", "Landscape"],
      tagMatch: "and",
      includeUntagged: true,
    });
    expect(names(filterImages(images, and))).toEqual([
      "nature-landscape",
      "untagged-fav",
      "untagged",
    ]);
    const or = { ...and, tagMatch: "or" as const };
    expect(names(filterImages(images, or))).toEqual([
      "nature-landscape",
      "untagged-fav",
      "nature",
      "landscape",
      "untagged",
    ]);
  });

  test("requires the favorite condition along with the tag condition", () => {
    const f = filter({
      favoriteOnly: true,
      tags: ["Nature"],
      includeUntagged: true,
    });
    expect(names(filterImages(images, f))).toEqual([
      "nature-landscape",
      "untagged-fav",
    ]);
  });

  test("distinguishes the case of tags", () => {
    expect(names(filterImages(images, filter({ tags: ["nature"] })))).toEqual([
      "lower-nature",
    ]);
    expect(names(filterImages(images, filter({ tags: ["NATURE"] })))).toEqual(
      []
    );
  });

  test("keeps the order of the images", () => {
    const reversed = [...images].reverse();
    const f = filter({ tags: ["Nature", "City"], tagMatch: "or" });
    expect(names(filterImages(reversed, f))).toEqual([
      "city",
      "nature",
      "nature-landscape",
    ]);
  });

  test("keeps nothing when nothing matches", () => {
    expect(filterImages(images, filter({ tags: ["Missing"] }))).toEqual([]);
    expect(filterImages([], NO_FILTER)).toEqual([]);
  });

  test("matchesFilter agrees with filterImages", () => {
    const f = filter({ tags: ["Nature"], favoriteOnly: true });
    expect(matchesFilter(images[0], f)).toBe(true);
    expect(matchesFilter(images[2], f)).toBe(false);
  });
});

// a(fav) b c(fav) d e(fav)
const row = [
  image("a", [], true),
  image("b"),
  image("c", [], true),
  image("d"),
  image("e", [], true),
];
const favorites = filter({ favoriteOnly: true });

describe("findAdjacentImages", () => {
  test("steps through the matching images when the image matches", () => {
    const { prev, next } = findAdjacentImages(row, favorites, "c");
    expect(prev?.filename).toBe("a");
    expect(next?.filename).toBe("e");
  });

  test("finds the nearest matching images when the image does not match", () => {
    const { prev, next } = findAdjacentImages(row, favorites, "d");
    expect(prev?.filename).toBe("c");
    expect(next?.filename).toBe("e");
  });

  test("finds none past the ends or for an unknown image", () => {
    expect(findAdjacentImages(row, favorites, "a").prev).toBeUndefined();
    expect(findAdjacentImages(row, favorites, "e").next).toBeUndefined();
    expect(findAdjacentImages(row, favorites, "zzz")).toEqual({});
    expect(
      findAdjacentImages(row, filter({ tags: ["Missing"] }), "c")
    ).toEqual({ prev: undefined, next: undefined });
  });
});

describe("findReturnImage", () => {
  test("is the image itself when it matches", () => {
    expect(findReturnImage(row, favorites, "c")?.filename).toBe("c");
  });

  test("is the nearest matching image, the earlier one on a tie", () => {
    expect(findReturnImage(row, favorites, "b")?.filename).toBe("a");
    expect(findReturnImage(row, favorites, "d")?.filename).toBe("c");
    const sparse = [
      image("x", [], true),
      image("y"),
      image("z"),
      image("w", [], true),
      image("v", [], true),
    ];
    expect(findReturnImage(sparse, favorites, "z")?.filename).toBe("w");
    expect(findReturnImage(sparse, favorites, "y")?.filename).toBe("x");
  });

  test("is the only side there is", () => {
    const tail = [image("a"), image("b", [], true), image("c")];
    expect(findReturnImage(tail, favorites, "a")?.filename).toBe("b");
    expect(findReturnImage(tail, favorites, "c")?.filename).toBe("b");
  });

  test("is undefined when nothing matches or the image is unknown", () => {
    expect(
      findReturnImage(row, filter({ tags: ["Missing"] }), "a")
    ).toBeUndefined();
    expect(findReturnImage(row, favorites, "zzz")).toBeUndefined();
  });
});

describe("withTagPatch", () => {
  const filter: GalleryFilter = {
    favoriteOnly: true,
    tags: ["Nature", "Landscape"],
    tagMatch: "or",
    includeUntagged: true,
  };

  test("renames the tag in place, keeping every other condition", () => {
    expect(withTagPatch(filter, { operation: "rename", from: "Nature", to: "Scenery" })).toEqual({
      ...filter,
      tags: ["Scenery", "Landscape"],
    });
  });

  test("names the new tag once when the filter already names it", () => {
    expect(
      withTagPatch(filter, { operation: "rename", from: "Nature", to: "Landscape" }).tags
    ).toEqual(["Landscape"]);
  });

  test("removes only the deleted tag", () => {
    expect(withTagPatch(filter, { operation: "delete", tag: "Nature" })).toEqual({
      ...filter,
      tags: ["Landscape"],
    });
  });

  test("returns the filter itself when it does not name the tag, comparing case", () => {
    expect(withTagPatch(filter, { operation: "delete", tag: "nature" })).toBe(filter);
    expect(withTagPatch(filter, { operation: "rename", from: "Sky", to: "Air" })).toBe(filter);
  });
});
