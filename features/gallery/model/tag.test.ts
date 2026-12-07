import { describe, expect, test } from "bun:test";
import { showsTagPatch, validateTagRename } from "./tag";

describe("validateTagRename", () => {
  const existing = ["Nature", "Landscape"];

  test("renames to the typed name without surrounding whitespace", () => {
    expect(validateTagRename("Nature", "  Scenery ", existing)).toEqual({
      status: "rename",
      to: "Scenery",
    });
  });

  test("treats a change of case as a rename", () => {
    expect(validateTagRename("Nature", "nature", existing)).toEqual({
      status: "rename",
      to: "nature",
    });
  });

  test("leaves the tag unchanged when the same name is typed", () => {
    expect(validateTagRename("Nature", " Nature ", existing)).toEqual({
      status: "unchanged",
    });
  });

  test("rejects an empty name and another existing tag", () => {
    expect(validateTagRename("Nature", "   ", existing).status).toBe("invalid");
    expect(validateTagRename("Nature", "Landscape", existing)).toEqual({
      status: "invalid",
      reason: "Tag already exists: Landscape",
    });
  });
});

describe("showsTagPatch", () => {
  test("a rename leaves the new name in place of the old one", () => {
    const rename = { operation: "rename", from: "Nature", to: "Scenery" } as const;
    expect(showsTagPatch(["Scenery", "Sky"], rename)).toBe(true);
    expect(showsTagPatch(["Nature", "Scenery"], rename)).toBe(false);
    expect(showsTagPatch(["Sky"], rename)).toBe(false);
  });

  test("a delete leaves the tag out", () => {
    expect(showsTagPatch(["Sky"], { operation: "delete", tag: "Nature" })).toBe(true);
    expect(showsTagPatch(["Nature"], { operation: "delete", tag: "Nature" })).toBe(false);
  });
});
