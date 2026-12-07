import { describe, expect, test } from "bun:test";
import type { GalleryImage } from "@/features/gallery/model/image";
import type { ImageMetadataUpdate } from "@/features/gallery/model/metadata";
import { GalleryApiError } from "../api";
import {
  GalleryChangeUnavailableError,
  GalleryData,
  type GalleryDataApi,
} from "./gallery-data";

/** A promise the test settles when it decides to. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const image = (filename: string, favorite = false): GalleryImage => ({
  filename,
  metadata: { tags: [], favorite },
});

/** An API whose every call waits until the test answers it. */
function controlledApi() {
  const fetches: ReturnType<typeof deferred<GalleryImage[]>>[] = [];
  const updates: ReturnType<typeof deferred<ImageMetadataUpdate[]>>[] = [];
  const deletes: ReturnType<typeof deferred<void>>[] = [];
  const api: GalleryDataApi = {
    fetchImages: () => {
      fetches.push(deferred());
      return fetches.at(-1)!.promise;
    },
    updateMetadata: () => {
      updates.push(deferred());
      return updates.at(-1)!.promise;
    },
    deleteImage: () => {
      deletes.push(deferred());
      return deletes.at(-1)!.promise;
    },
  };
  return { api, fetches, updates, deletes };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

const outcomeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error) =>
      error instanceof GalleryChangeUnavailableError ? "unavailable" : "failed"
  );

async function loaded(images: GalleryImage[]) {
  const control = controlledApi();
  const data = new GalleryData(control.api);
  const load = data.load();
  await settled();
  control.fetches[0].resolve(images);
  expect(await load).toBe(true);
  return { data, ...control };
}

describe("GalleryData", () => {
  test("accepts a change only once the gallery is loaded and confirmed", async () => {
    const control = controlledApi();
    const data = new GalleryData(control.api);
    expect(data.getSnapshot().canChange).toBe(false);
    expect(await outcomeOf(data.updateMetadata(["a.jpg"], { favorite: true }))).toBe(
      "unavailable"
    );

    const load = data.load();
    await settled();
    control.fetches[0].resolve([image("a.jpg")]);
    await load;
    expect(data.getSnapshot().canChange).toBe(true);
  });

  test("joins a load requested before the queued one starts", async () => {
    const control = controlledApi();
    const data = new GalleryData(control.api);
    const first = data.load();
    const second = data.load();
    expect(second).toBe(first);
    await settled();
    expect(control.fetches).toHaveLength(1);
  });

  test("a reload requested during a change starts only after the change is reflected", async () => {
    const { data, fetches, updates } = await loaded([image("a.jpg")]);

    const change = data.updateMetadata(["a.jpg"], { favorite: true });
    const reload = data.load();
    await settled();
    expect(fetches).toHaveLength(1);
    expect(data.getSnapshot().isUpdating).toBe(true);

    updates[0].resolve([
      { filename: "a.jpg", metadata: { tags: [], favorite: true } },
    ]);
    await change;
    await settled();
    expect(fetches).toHaveLength(2);

    // The reload answers with what the server held after the change.
    fetches[1].resolve([image("a.jpg", true), image("b.jpg")]);
    expect(await reload).toBe(true);
    expect(data.getSnapshot().state).toEqual({
      status: "ready",
      images: [image("a.jpg", true), image("b.jpg")],
      confirmed: true,
    });
  });

  test("refuses a change while a reload runs", async () => {
    const { data, fetches, updates } = await loaded([image("a.jpg")]);

    const reload = data.load();
    expect(data.getSnapshot().canChange).toBe(false);
    expect(await outcomeOf(data.deleteImage("a.jpg"))).toBe("unavailable");
    expect(await outcomeOf(data.updateMetadata(["a.jpg"], { favorite: true }))).toBe(
      "unavailable"
    );

    await settled();
    fetches[1].resolve([image("a.jpg")]);
    await reload;
    expect(updates).toHaveLength(0);
    expect(data.getSnapshot().canChange).toBe(true);
  });

  test("refuses a second change while one runs", async () => {
    const { data, updates } = await loaded([image("a.jpg")]);
    const first = data.updateMetadata(["a.jpg"], { favorite: true });
    expect(await outcomeOf(data.updateMetadata(["a.jpg"], { favorite: false }))).toBe(
      "unavailable"
    );
    await settled();
    expect(updates).toHaveLength(1);
    updates[0].resolve([
      { filename: "a.jpg", metadata: { tags: [], favorite: true } },
    ]);
    await first;
  });

  test("refuses a change to an image that is not in the gallery", async () => {
    const { data, updates } = await loaded([image("a.jpg")]);
    for (const filenames of [[], ["b.jpg"], ["a.jpg", "b.jpg"]]) {
      expect(await outcomeOf(data.updateMetadata(filenames, { favorite: true }))).toBe(
        "unavailable"
      );
    }
    expect(await outcomeOf(data.deleteImage("b.jpg"))).toBe("unavailable");
    expect(updates).toHaveLength(0);
  });

  test("reloads after a change with an unknown outcome and accepts changes again", async () => {
    const { data, fetches, deletes } = await loaded([image("a.jpg")]);

    const change = outcomeOf(data.deleteImage("a.jpg"));
    await settled();
    deletes[0].reject(new GalleryApiError("Could not reach the server", "unknown"));
    await settled();
    expect(fetches).toHaveLength(2);
    expect(data.getSnapshot().isUpdating).toBe(true);
    fetches[1].resolve([]);

    expect(await change).toBe("failed");
    expect(data.getSnapshot()).toEqual({
      state: { status: "ready", images: [], confirmed: true },
      isUpdating: false,
      canChange: true,
    });
  });

  test("stays unconfirmed when the reload after an unknown outcome fails", async () => {
    const { data, fetches, updates } = await loaded([image("a.jpg")]);

    const change = data.updateMetadata(["a.jpg"], { favorite: true });
    await settled();
    updates[0].reject(new GalleryApiError("Could not reach the server", "unknown"));
    await settled();
    fetches[1].reject(new GalleryApiError("Could not reach the server", "unknown"));

    await expect(change).rejects.toThrow("could not be confirmed");
    expect(data.getSnapshot()).toEqual({
      state: { status: "ready", images: [image("a.jpg")], confirmed: false },
      isUpdating: false,
      canChange: false,
    });
    expect(await outcomeOf(data.updateMetadata(["a.jpg"], { favorite: true }))).toBe(
      "unavailable"
    );
    expect(updates).toHaveLength(1);

    const reload = data.load();
    await settled();
    fetches[2].resolve([image("a.jpg", true)]);
    expect(await reload).toBe(true);
    expect(data.getSnapshot().canChange).toBe(true);
  });

  test("a reload queued during a change with an unknown outcome runs after the change's own reload", async () => {
    const { data, fetches, updates } = await loaded([image("a.jpg")]);

    const change = outcomeOf(data.updateMetadata(["a.jpg"], { favorite: true }));
    const reload = data.load();
    await settled();
    updates[0].reject(new GalleryApiError("Could not reach the server", "unknown"));
    await settled();
    expect(fetches).toHaveLength(2);
    fetches[1].reject(new Error("offline"));
    expect(await change).toBe("failed");
    await settled();

    expect(fetches).toHaveLength(3);
    fetches[2].resolve([image("a.jpg", true)]);
    expect(await reload).toBe(true);
    expect(data.getSnapshot().state).toEqual({
      status: "ready",
      images: [image("a.jpg", true)],
      confirmed: true,
    });
  });

  test("keeps the gallery confirmed when the server rejects a change", async () => {
    const { data, fetches, updates } = await loaded([image("a.jpg")]);
    const change = data.updateMetadata(["a.jpg"], { favorite: true });
    await settled();
    updates[0].reject(new GalleryApiError("Image not found: a.jpg", "rejected"));
    await expect(change).rejects.toThrow("Image not found: a.jpg");
    expect(fetches).toHaveLength(1);
    expect(data.getSnapshot().canChange).toBe(true);
  });
});
