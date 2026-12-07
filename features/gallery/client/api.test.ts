import { afterEach, describe, expect, mock, test } from "bun:test";
import {
  deleteImage,
  fetchImages,
  GalleryApiError,
  updateMetadata,
} from "./api";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const respond = (handler: (url: string, init?: RequestInit) => Response) => {
  const fn = mock(async (url: string | URL | Request, init?: RequestInit) =>
    handler(String(url), init)
  );
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
};

const outcomeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error) => (error instanceof GalleryApiError ? error.outcome : `${error}`)
  );

describe("updateMetadata", () => {
  test("sends one batch request and resolves with the updated metadata", async () => {
    const updated = [
      { filename: "a.jpg", metadata: { tags: ["Nature"], favorite: false } },
    ];
    const fn = respond(() => Response.json({ updated }));

    const result = await updateMetadata(["a.jpg"], { tags: { add: ["Nature"] } });

    expect(result).toEqual(updated);
    const [url, init] = fn.mock.calls[0];
    expect(url).toBe("/api/images/metadata");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init?.body as string)).toEqual({
      filenames: ["a.jpg"],
      tags: { add: ["Nature"] },
    });
  });

  test("is rejected when the API explains the failure", async () => {
    respond(() => Response.json({ error: "Image not found: a.jpg" }, { status: 404 }));
    const promise = updateMetadata(["a.jpg"], { favorite: true });
    expect(await outcomeOf(promise)).toBe("rejected");
    await expect(promise).rejects.toThrow("Image not found: a.jpg");
  });

  test("has an unknown outcome when the server cannot be reached", async () => {
    respond(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await outcomeOf(updateMetadata(["a.jpg"], { favorite: true }))).toBe(
      "unknown"
    );
  });

  test("has an unknown outcome when something else than the API answers", async () => {
    respond(() => new Response("<html>Bad Gateway</html>", { status: 502 }));
    expect(await outcomeOf(updateMetadata(["a.jpg"], { favorite: true }))).toBe(
      "unknown"
    );

    respond(() => new Response("<html>Sign in</html>", { status: 200 }));
    expect(await outcomeOf(updateMetadata(["a.jpg"], { favorite: true }))).toBe(
      "unknown"
    );
  });
});

describe("deleteImage", () => {
  test("resolves when metadata cleanup is pending", async () => {
    const fn = respond(() => Response.json({ metadataCleanup: "pending" }));
    expect(await outcomeOf(deleteImage("a b#.jpg"))).toBe("resolved");
    expect(fn.mock.calls[0][0]).toBe("/api/images/a%20b%23.jpg");
    expect(fn.mock.calls[0][1]?.method).toBe("DELETE");
  });

  test("resolves on an empty 200", async () => {
    respond(() => new Response(null, { status: 200 }));
    expect(await outcomeOf(deleteImage("a.jpg"))).toBe("resolved");
  });

  test("is rejected when the image is not found", async () => {
    respond(() => Response.json({ error: "Image not found" }, { status: 404 }));
    expect(await outcomeOf(deleteImage("a.jpg"))).toBe("rejected");
  });
});

describe("fetchImages", () => {
  test("resolves with the images", async () => {
    const images = [{ filename: "a.jpg", metadata: { tags: [], favorite: false } }];
    respond(() => Response.json(images));
    expect(await fetchImages()).toEqual(images);
  });
});
