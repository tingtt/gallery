import { describe, expect, test } from "bun:test";
import { tagsInUse, withUpdatedMetadata, type GalleryImage } from "./image";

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
