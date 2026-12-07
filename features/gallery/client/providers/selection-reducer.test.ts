import { describe, expect, test } from "bun:test";
import {
  INACTIVE_SELECTION,
  selectionReducer,
  type SelectionAction,
  type SelectionState,
} from "./selection-reducer";

const SCOPE = ["a", "b", "c", "d", "e", "f"];

const run = (
  state: SelectionState,
  ...actions: SelectionAction[]
): SelectionState => actions.reduce(selectionReducer, state);

const started = (...actions: SelectionAction[]) =>
  run(
    INACTIVE_SELECTION,
    { type: "start", origin: "favorite=true", scope: SCOPE },
    ...actions
  );

const selectedOf = (state: SelectionState) =>
  state.mode == "active" ? Array.from(state.selected).sort() : undefined;
const anchorOf = (state: SelectionState) =>
  state.mode == "active" ? state.anchor : undefined;

describe("mode", () => {
  test("starts with nothing selected within a copy of the scope", () => {
    const scope = [...SCOPE];
    const state = run(INACTIVE_SELECTION, {
      type: "start",
      origin: "o",
      scope,
    });
    expect(state).toEqual({
      mode: "active",
      origin: "o",
      scope: SCOPE,
      selected: new Set(),
    });
    scope.pop();
    expect(state.mode == "active" && state.scope).toEqual(SCOPE);
  });

  test("keeps an active selection when started again", () => {
    const state = started({ type: "toggle", filename: "a" });
    expect(
      selectionReducer(state, { type: "start", origin: "x", scope: ["z"] })
    ).toBe(state);
  });

  test("forgets the selection when stopped, and starts afresh", () => {
    const stopped = started({ type: "toggle", filename: "a" }, { type: "stop" });
    expect(stopped).toEqual({ mode: "inactive" });
    expect(
      run(stopped, { type: "start", origin: "o", scope: ["c", "a"] })
    ).toEqual({
      mode: "active",
      origin: "o",
      scope: ["c", "a"],
      selected: new Set(),
    });
  });

  test("ignores selecting while inactive", () => {
    const actions: SelectionAction[] = [
      { type: "stop" },
      { type: "toggle", filename: "a" },
      { type: "selectRange", filename: "a" },
      { type: "selectAll" },
      { type: "clear" },
      { type: "exclude", filenames: ["a"] },
    ];
    for (const action of actions) {
      expect(selectionReducer(INACTIVE_SELECTION, action)).toBe(
        INACTIVE_SELECTION
      );
    }
  });
});

describe("toggle", () => {
  test("selects and deselects, making the image the anchor", () => {
    const selected = started({ type: "toggle", filename: "c" });
    expect(selectedOf(selected)).toEqual(["c"]);
    expect(anchorOf(selected)).toBe("c");
    const deselected = run(
      selected,
      { type: "toggle", filename: "e" },
      { type: "toggle", filename: "c" }
    );
    expect(selectedOf(deselected)).toEqual(["e"]);
    expect(anchorOf(deselected)).toBe("c");
  });
});

describe("selectRange", () => {
  test("adds from the anchor forward, both ends included", () => {
    const state = started(
      { type: "toggle", filename: "b" },
      { type: "selectRange", filename: "d" }
    );
    expect(selectedOf(state)).toEqual(["b", "c", "d"]);
    expect(anchorOf(state)).toBe("b");
  });

  test("adds from the anchor backward, both ends included", () => {
    const state = started(
      { type: "toggle", filename: "e" },
      { type: "selectRange", filename: "c" }
    );
    expect(selectedOf(state)).toEqual(["c", "d", "e"]);
  });

  test("keeps the selection outside the range, contiguous or not", () => {
    const state = started(
      { type: "toggle", filename: "a" },
      { type: "toggle", filename: "f" },
      { type: "toggle", filename: "c" },
      { type: "selectRange", filename: "d" }
    );
    expect(selectedOf(state)).toEqual(["a", "c", "d", "f"]);
  });

  test("adds within a range even when its ends were deselected", () => {
    const state = started(
      { type: "toggle", filename: "b" },
      { type: "toggle", filename: "b" },
      { type: "selectRange", filename: "c" }
    );
    expect(selectedOf(state)).toEqual(["b", "c"]);
  });

  test("keeps the anchor across ranges", () => {
    const state = started(
      { type: "toggle", filename: "c" },
      { type: "selectRange", filename: "e" },
      { type: "selectRange", filename: "a" }
    );
    expect(anchorOf(state)).toBe("c");
    expect(selectedOf(state)).toEqual(["a", "b", "c", "d", "e"]);
  });

  test("selects the image alone and anchors it without an anchor", () => {
    const state = started({ type: "selectRange", filename: "d" });
    expect(selectedOf(state)).toEqual(["d"]);
    expect(anchorOf(state)).toBe("d");
  });
});

describe("selectAll and clear", () => {
  test("select the whole scope, or nothing while still active", () => {
    const all = started({ type: "toggle", filename: "b" }, { type: "selectAll" });
    expect(selectedOf(all)).toEqual(SCOPE);
    expect(anchorOf(all)).toBeUndefined();
    const none = run(
      all,
      { type: "toggle", filename: "b" },
      { type: "clear" }
    );
    expect(none.mode).toBe("active");
    expect(selectedOf(none)).toEqual([]);
    expect(anchorOf(none)).toBeUndefined();
  });

  test("a range after them starts from the image alone", () => {
    const state = started(
      { type: "toggle", filename: "a" },
      { type: "clear" },
      { type: "selectRange", filename: "c" }
    );
    expect(selectedOf(state)).toEqual(["c"]);
  });
});

describe("scope", () => {
  test("refuses images outside it", () => {
    const state = started({ type: "toggle", filename: "a" });
    expect(selectionReducer(state, { type: "toggle", filename: "z" })).toBe(
      state
    );
    expect(
      selectionReducer(state, { type: "selectRange", filename: "z" })
    ).toBe(state);
  });

  test("ranges follow the order of the scope, not of the names", () => {
    const state = run(
      INACTIVE_SELECTION,
      { type: "start", origin: "o", scope: ["e", "a", "c", "b"] },
      { type: "toggle", filename: "a" },
      { type: "selectRange", filename: "b" }
    );
    expect(selectedOf(state)).toEqual(["a", "b", "c"]);
  });

  test("excluded images leave the scope, the selection and the anchor", () => {
    const state = started(
      { type: "toggle", filename: "a" },
      { type: "toggle", filename: "c" },
      { type: "exclude", filenames: ["c", "d"] }
    );
    expect(state.mode == "active" && state.scope).toEqual(["a", "b", "e", "f"]);
    expect(selectedOf(state)).toEqual(["a"]);
    expect(anchorOf(state)).toBeUndefined();
    expect(selectedOf(run(state, { type: "selectAll" }))).toEqual([
      "a",
      "b",
      "e",
      "f",
    ]);
  });
});

test("never modifies the given state", () => {
  const before = started(
    { type: "toggle", filename: "b" },
    { type: "toggle", filename: "d" }
  );
  if (before.mode != "active") throw new Error("not active");
  const scope = [...before.scope];
  const selected = Array.from(before.selected);
  const actions: SelectionAction[] = [
    { type: "toggle", filename: "b" },
    { type: "toggle", filename: "e" },
    { type: "selectRange", filename: "f" },
    { type: "selectAll" },
    { type: "clear" },
    { type: "exclude", filenames: ["b"] },
    { type: "stop" },
  ];
  for (const action of actions) {
    const after = selectionReducer(before, action);
    expect(after).not.toBe(before);
    if (after.mode == "active") {
      expect(after.selected).not.toBe(before.selected);
    }
  }
  expect(before.scope).toEqual(scope);
  expect(Array.from(before.selected)).toEqual(selected);
  expect(before.anchor).toBe("d");
});
