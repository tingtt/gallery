import { expect, test } from "bun:test";
import { runGalleryMutation } from "./mutation-lock";

test("is shared by separately loaded module instances", async () => {
  // A distinct specifier yields a second module instance, as a separately
  // bundled route handler would have.
  const specifier = "./mutation-lock.ts?another-bundle";
  const other: typeof import("./mutation-lock") = await import(specifier);
  expect(other.runGalleryMutation).not.toBe(runGalleryMutation);
  expect(() =>
    runGalleryMutation(() => other.runGalleryMutation(() => "nested"))
  ).toThrow("already running");
});

test("is released when a mutation throws", () => {
  expect(() =>
    runGalleryMutation(() => {
      throw new Error("failed");
    })
  ).toThrow("failed");
  expect(runGalleryMutation(() => "next")).toBe("next");
});

test("rejects an asynchronous mutation", () => {
  expect(() => runGalleryMutation(async () => "late")).toThrow(
    "must complete synchronously"
  );
  expect(runGalleryMutation(() => "next")).toBe("next");
});
