import { describe, expect, test } from "bun:test";
import { NO_FILTER, type GalleryFilter } from "../model/filter";
import {
  anchorOf,
  galleryHref,
  imageHref,
  parseFilter,
  serializeFilter,
} from "./filter-url";

const parse = (query: string) => parseFilter(new URLSearchParams(query));

const roundTrip = (filter: GalleryFilter) => parse(serializeFilter(filter));

describe("parseFilter / serializeFilter", () => {
  test("the default filter is an empty query", () => {
    expect(serializeFilter(NO_FILTER)).toBe("");
    expect(parse("")).toEqual(NO_FILTER);
  });

  test("round-trips every condition", () => {
    const filters: GalleryFilter[] = [
      { favoriteOnly: true, tags: [], tagMatch: "and", includeUntagged: false },
      {
        favoriteOnly: false,
        tags: ["Nature", "Landscape"],
        tagMatch: "and",
        includeUntagged: false,
      },
      {
        favoriteOnly: true,
        tags: ["Nature"],
        tagMatch: "or",
        includeUntagged: true,
      },
    ];
    for (const filter of filters) {
      expect(roundTrip(filter)).toEqual(filter);
    }
  });

  test("reads the documented URLs", () => {
    expect(parse("tag=Nature&tag=Landscape&match=and")).toEqual({
      favoriteOnly: false,
      tags: ["Nature", "Landscape"],
      tagMatch: "and",
      includeUntagged: false,
    });
    expect(parse("tag=Nature&untagged=true&favorite=true")).toEqual({
      favoriteOnly: true,
      tags: ["Nature"],
      tagMatch: "and",
      includeUntagged: true,
    });
  });

  test("encodes tags with Japanese, spaces and reserved characters", () => {
    const tags = ["風景", "a b", "a&b=c", "100%", "#x?/+", "Nature"];
    const filter: GalleryFilter = { ...NO_FILTER, tags };
    const query = serializeFilter(filter);
    expect(query).not.toContain("&b=c");
    expect(roundTrip(filter).tags).toEqual(tags);
  });

  test("distinguishes the case of tags", () => {
    expect(parse("tag=Nature&tag=nature").tags).toEqual(["Nature", "nature"]);
  });

  test("drops empty and repeated tags", () => {
    expect(parse("tag=&tag=%20&tag=A&tag=A&tag=%20A%20").tags).toEqual(["A"]);
  });

  test("treats invalid values as the default", () => {
    expect(parse("favorite=1&match=xor&untagged=yes")).toEqual(NO_FILTER);
    expect(parse("match=OR").tagMatch).toBe("and");
  });

  test("keeps tags that no image has", () => {
    expect(parse("tag=Missing").tags).toEqual(["Missing"]);
  });
});

describe("galleryHref / imageHref", () => {
  const filter: GalleryFilter = {
    ...NO_FILTER,
    favoriteOnly: true,
    tags: ["風景 & 空"],
  };

  test("keep the filter", () => {
    const list = new URL(galleryHref(filter), "http://localhost");
    expect(list.pathname).toBe("/");
    expect(parseFilter(list.searchParams)).toEqual(filter);

    const view = new URL(imageHref(filter, "a.jpg"), "http://localhost");
    expect(view.pathname).toBe("/view/a.jpg");
    expect(parseFilter(view.searchParams)).toEqual(filter);
  });

  test("leave the query out without conditions", () => {
    expect(galleryHref(NO_FILTER)).toBe("/");
    expect(galleryHref(NO_FILTER, "a.jpg")).toBe("/#a.jpg");
    expect(imageHref(NO_FILTER, "a.jpg")).toBe("/view/a.jpg");
  });

  test("encode filenames with Japanese, spaces and reserved characters", () => {
    for (const filename of ["写真 1.jpg", "a#b?c&d=%.png", "a/b.gif"]) {
      const view = new URL(imageHref(filter, filename), "http://localhost");
      expect(decodeURIComponent(view.pathname)).toBe(`/view/${filename}`);
      expect(view.pathname.split("/")).toHaveLength(3);
      expect(parseFilter(view.searchParams)).toEqual(filter);

      const list = new URL(galleryHref(filter, filename), "http://localhost");
      expect(anchorOf(list.hash)).toBe(filename);
      expect(parseFilter(list.searchParams)).toEqual(filter);
    }
  });
});

describe("anchorOf", () => {
  test("is undefined without a fragment", () => {
    expect(anchorOf("")).toBeUndefined();
    expect(anchorOf("#")).toBeUndefined();
  });

  test("keeps a fragment that is not encoded", () => {
    expect(anchorOf("#100%")).toBe("100%");
  });
});
