import { afterEach, describe, expect, mock, test } from "bun:test";
import {
  deleteImage,
  fetchImages,
  GalleryApiError,
  patchTags,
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

  test("has an unknown outcome when the answer does not describe the named images", async () => {
    const metadata = { tags: ["Nature"], favorite: false };
    const invalidBodies = [
      { updated: [{ filename: "a.jpg", metadata: { tags: [1], favorite: false } }] },
      { updated: [{ filename: "a.jpg", metadata: { tags: [], favorite: "no" } }] },
      { updated: [{ filename: "a.jpg" }] },
      { updated: [{ filename: "", metadata }] },
      { updated: [] },
      { updated: [{ filename: "b.jpg", metadata }] },
      {
        updated: [
          { filename: "a.jpg", metadata },
          { filename: "b.jpg", metadata },
        ],
      },
      {
        updated: [
          { filename: "a.jpg", metadata },
          { filename: "a.jpg", metadata },
        ],
      },
    ];
    for (const body of invalidBodies) {
      respond(() => Response.json(body));
      expect(await outcomeOf(updateMetadata(["a.jpg"], { favorite: true }))).toBe(
        "unknown"
      );
    }
  });

  test("accepts the metadata of several named images in any order", async () => {
    const metadata = { tags: [], favorite: true };
    const updated = [
      { filename: "b.jpg", metadata },
      { filename: "a.jpg", metadata },
    ];
    respond(() => Response.json({ updated }));
    expect(await updateMetadata(["a.jpg", "b.jpg"], { favorite: true })).toEqual(
      updated
    );
  });
});

/** The answer the request ends with after being redirected. */
const redirected = (res: Response): Response => {
  Object.defineProperty(res, "redirected", { value: true });
  return res;
};

describe("redirected answers", () => {
  test("have an unknown outcome even when they look like an API answer", async () => {
    respond(() => redirected(new Response(null, { status: 200 })));
    expect(await outcomeOf(deleteImage("a.jpg"))).toBe("unknown");

    respond(() => redirected(Response.json({ metadataCleanup: "pending" })));
    expect(await outcomeOf(deleteImage("a.jpg"))).toBe("unknown");

    respond(() =>
      redirected(Response.json({ error: "Not found" }, { status: 404 }))
    );
    expect(await outcomeOf(deleteImage("a.jpg"))).toBe("unknown");

    const metadata = { tags: [], favorite: true };
    respond(() =>
      redirected(Response.json({ updated: [{ filename: "a.jpg", metadata }] }))
    );
    expect(await outcomeOf(updateMetadata(["a.jpg"], { favorite: true }))).toBe(
      "unknown"
    );

    respond(() => redirected(Response.json([])));
    expect(await outcomeOf(fetchImages())).toBe("unknown");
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

  test("has an unknown outcome when the server cannot be reached", async () => {
    respond(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await outcomeOf(deleteImage("a.jpg"))).toBe("unknown");
  });

  test("has an unknown outcome on any other successful answer", async () => {
    const answers = [
      () => new Response("<html>Sign in</html>", { status: 200 }),
      () => Response.json({ ok: true }),
      () => Response.json({ metadataCleanup: "done" }),
      () => Response.json({ metadataCleanup: "pending", extra: 1 }),
      () => Response.json([]),
      () => new Response(null, { status: 204 }),
      () => Response.json({ metadataCleanup: "pending" }, { status: 201 }),
    ];
    for (const answer of answers) {
      respond(answer);
      expect(await outcomeOf(deleteImage("a.jpg"))).toBe("unknown");
    }
  });
});

describe("fetchImages", () => {
  test("resolves with the images", async () => {
    const images = [{ filename: "a.jpg", metadata: { tags: [], favorite: false } }];
    respond(() => Response.json(images));
    expect(await fetchImages()).toEqual(images);
  });

  test("resolves with images that have a size", async () => {
    const images = [
      {
        filename: "a.jpg",
        width: 640,
        height: 480,
        metadata: { tags: ["Nature"], favorite: true },
      },
    ];
    respond(() => Response.json(images));
    expect(await fetchImages()).toEqual(images);
  });

  test("has an unknown outcome when an image is malformed", async () => {
    const metadata = { tags: [], favorite: false };
    const invalidBodies = [
      { images: [] },
      [{ metadata }],
      [{ filename: 1, metadata }],
      [{ filename: "a.jpg" }],
      [{ filename: "a.jpg", metadata: { tags: "Nature", favorite: false } }],
      [{ filename: "a.jpg", metadata: { tags: [null], favorite: false } }],
      [{ filename: "a.jpg", metadata: { tags: [], favorite: 1 } }],
      [{ filename: "a.jpg", width: "640", metadata }],
      [{ filename: "a.jpg", height: null, metadata }],
    ];
    for (const body of invalidBodies) {
      respond(() => Response.json(body));
      expect(await outcomeOf(fetchImages())).toBe("unknown");
    }
    respond(() => new Response("<html>Sign in</html>", { status: 200 }));
    expect(await outcomeOf(fetchImages())).toBe("unknown");
  });
});

describe("patchTags", () => {
  const rename = { operation: "rename", from: "Nature", to: "Scenery" } as const;

  test("sends the patch alone and resolves with the updated metadata", async () => {
    const updated = [
      { filename: "a.jpg", metadata: { tags: ["Scenery", "Sky"], favorite: true } },
    ];
    const fn = respond(() => Response.json({ updated }));

    expect(await patchTags(rename)).toEqual(updated);
    const [url, init] = fn.mock.calls[0];
    expect(url).toBe("/api/tags");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init?.body as string)).toEqual(rename);

    respond(() => Response.json({ updated: [{ filename: "a.jpg", metadata: { tags: [], favorite: false } }] }));
    expect(await patchTags({ operation: "delete", tag: "Nature" })).toHaveLength(1);
  });

  test("resolves with no update when no image had the tag", async () => {
    respond(() => Response.json({ updated: [] }));
    expect(await patchTags({ operation: "delete", tag: "Nature" })).toEqual([]);
  });

  test("is rejected when the new name is already a tag", async () => {
    respond(() => Response.json({ error: "Tag already exists: Scenery" }, { status: 409 }));
    const promise = patchTags(rename);
    expect(await outcomeOf(promise)).toBe("rejected");
    await expect(promise).rejects.toThrow("Tag already exists: Scenery");
  });

  test("has an unknown outcome when the server cannot be reached", async () => {
    respond(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await outcomeOf(patchTags(rename))).toBe("unknown");
  });

  test("has an unknown outcome when the answer is malformed or does not show the patch", async () => {
    const renamed = { tags: ["Scenery"], favorite: false };
    const invalidBodies = [
      {},
      { updated: {} },
      { updated: [{ filename: "a.jpg", metadata: { tags: [1], favorite: false } }] },
      { updated: [{ filename: "a.jpg" }] },
      {
        updated: [
          { filename: "a.jpg", metadata: renamed },
          { filename: "a.jpg", metadata: renamed },
        ],
      },
      { updated: [{ filename: "a.jpg", metadata: { tags: ["Nature"], favorite: false } }] },
      {
        updated: [
          { filename: "a.jpg", metadata: { tags: ["Nature", "Scenery"], favorite: false } },
        ],
      },
    ];
    for (const body of invalidBodies) {
      respond(() => Response.json(body));
      expect(await outcomeOf(patchTags(rename))).toBe("unknown");
    }
    respond(() => new Response("<html>Sign in</html>", { status: 200 }));
    expect(await outcomeOf(patchTags(rename))).toBe("unknown");
  });
});
