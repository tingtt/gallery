const LOCK = Symbol.for("tingtt.gallery.mutation-lock");

interface LockState {
  held: boolean;
}

/**
 * Runs a change to the gallery (image deletion, metadata and tag updates)
 * exclusively within this process.
 *
 * The mutation must be synchronous: no other request can then run between
 * checking that an image exists and writing its metadata, and the lock is
 * released when the mutation returns or throws. Holding the lock again from
 * inside a mutation is rejected.
 *
 * The lock state lives on `globalThis`, so route handlers bundled separately
 * share it.
 */
export function runGalleryMutation<T>(mutation: () => T): T {
  const registry = globalThis as { [LOCK]?: LockState };
  const lock = (registry[LOCK] ??= { held: false });
  if (lock.held) {
    throw new Error("A gallery mutation is already running");
  }
  lock.held = true;
  try {
    const result = mutation();
    if (isThenable(result)) {
      throw new Error("A gallery mutation must complete synchronously");
    }
    return result;
  } finally {
    lock.held = false;
  }
}

const isThenable = (value: unknown) =>
  typeof (value as PromiseLike<unknown> | undefined)?.then === "function";
