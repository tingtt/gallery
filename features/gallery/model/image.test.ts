import { describe, expect, test } from "bun:test";
import {
  accountsForTagPatch,
  summarizeTags,
  tagsInUse,
  withUpdatedMetadata,
  type GalleryImage,
} from "./image";

const image = (
  filename: string,
  tags: string[] = [],
  favorite = false
): GalleryImage => ({
  filename,
  width: 10,
  height: 20,
  metadata: { tags, favorite },
});

describe("withUpdatedMetadata", () => {
  test("reflects the updated images only, keeping the order", () => {
    const images = [image("c.jpg"), image("a.jpg", ["Old"]), image("b.jpg")];
    const result = withUpdatedMetadata(images, [
      { filename: "a.jpg", metadata: { tags: ["Nature"], favorite: true } },
    ]);

    expect(result.map((v) => v.filename)).toEqual(["c.jpg", "a.jpg", "b.jpg"]);
    expect(result[1]).toEqual({
      filename: "a.jpg",
      width: 10,
      height: 20,
      metadata: { tags: ["Nature"], favorite: true },
    });
    expect(result[0]).toBe(images[0]);
    expect(result[2]).toBe(images[2]);
  });

  test("ignores updates of images it does not have", () => {
    const images = [image("a.jpg")];
    const result = withUpdatedMetadata(images, [
      { filename: "gone.jpg", metadata: { tags: ["X"], favorite: true } },
    ]);
    expect(result).toEqual(images);
  });
});

describe("tagsInUse", () => {
  test("lists each tag once, distinguishing case", () => {
    const images = [
      image("a.jpg", ["Nature", "sky"]),
      image("b.jpg", ["nature", "Nature"]),
      image("c.jpg"),
    ];
    const tags = tagsInUse(images);
    expect(tags).toHaveLength(3);
    expect(new Set(tags)).toEqual(new Set(["Nature", "nature", "sky"]));
  });
});

describe("summarizeTags", () => {
  test("counts the images of each tag once, distinguishing case", () => {
    const images = [
      image("a.jpg", ["Nature", "sky"]),
      image("b.jpg", ["nature", "Nature", "Nature"]),
      image("c.jpg"),
    ];
    const summaries = summarizeTags(images);
    expect(summaries).toHaveLength(3);
    expect(new Map(summaries.map((s) => [s.name, s.imageCount]))).toEqual(
      new Map([
        ["Nature", 2],
        ["nature", 1],
        ["sky", 1],
      ])
    );
    expect(summaries.map((s) => s.name)).toEqual(tagsInUse(images));
  });

  test("has no tag when no image has one", () => {
    expect(summarizeTags([image("a.jpg")])).toEqual([]);
  });
});

describe("accountsForTagPatch", () => {
  const images = [image("a.jpg", ["Nature"]), image("b.jpg", ["Sky"]), image("c.jpg", ["Nature"])];
  const update = (filename: string, tags: string[]) => ({
    filename,
    metadata: { tags, favorite: false },
  });
  const rename = { operation: "rename", from: "Nature", to: "Scenery" } as const;

  test("holds when the updates are exactly the images with the tag", () => {
    expect(
      accountsForTagPatch(images, rename, [update("c.jpg", ["Scenery"]), update("a.jpg", ["Scenery"])])
    ).toBe(true);
    expect(accountsForTagPatch(images, { operation: "delete", tag: "Gone" }, [])).toBe(true);
  });

  test("fails when the server had the tag on other images than shown", () => {
    expect(accountsForTagPatch(images, rename, [update("a.jpg", ["Scenery"])])).toBe(false);
    expect(
      accountsForTagPatch(images, { operation: "delete", tag: "Nature" }, [
        update("a.jpg", []),
        update("c.jpg", []),
        update("new.jpg", []),
      ])
    ).toBe(false);
  });
});
