/**
 * The selection of images on the list, as `GallerySelectionProvider` keeps
 * it.
 *
 * While active, the selection works within `scope`: the filenames browsed
 * when it started, in their order. `selected` is a subset of the scope and
 * `anchor`, when set, is in the scope too. Nothing is kept while inactive.
 */
export type SelectionState =
  | { mode: "inactive" }
  | {
      mode: "active";
      /** The filter (serialized) the scope was browsed with. */
      origin: string;
      scope: readonly string[];
      selected: ReadonlySet<string>;
      /** Where a range selection starts: the image toggled last. */
      anchor?: string;
    };

export type SelectionAction =
  | { type: "start"; origin: string; scope: readonly string[] }
  | { type: "stop" }
  | { type: "toggle"; filename: string }
  | { type: "selectRange"; filename: string }
  | { type: "selectAll" }
  | { type: "clear" }
  /** Takes the images out of the scope (and the selection) for good. */
  | { type: "exclude"; filenames: readonly string[] };

export const INACTIVE_SELECTION: SelectionState = Object.freeze({
  mode: "inactive",
});

/**
 * The selection after `action`. An action that does not apply (anything but
 * `start` while inactive, `start` while active, or an image outside the
 * scope) returns `state` itself. The given state is never modified.
 */
export function selectionReducer(
  state: SelectionState,
  action: SelectionAction
): SelectionState {
  if (action.type == "start") {
    return state.mode == "inactive"
      ? {
          mode: "active",
          origin: action.origin,
          scope: [...action.scope],
          selected: new Set(),
        }
      : state;
  }
  if (state.mode == "inactive") {
    return state;
  }
  switch (action.type) {
    case "stop":
      return INACTIVE_SELECTION;
    case "toggle": {
      if (!state.scope.includes(action.filename)) {
        return state;
      }
      const selected = new Set(state.selected);
      if (!selected.delete(action.filename)) {
        selected.add(action.filename);
      }
      return { ...state, selected, anchor: action.filename };
    }
    case "selectRange": {
      const to = state.scope.indexOf(action.filename);
      if (to == -1) {
        return state;
      }
      const from =
        state.anchor === undefined ? -1 : state.scope.indexOf(state.anchor);
      if (from == -1) {
        return {
          ...state,
          selected: new Set(state.selected).add(action.filename),
          anchor: action.filename,
        };
      }
      const range = state.scope.slice(
        Math.min(from, to),
        Math.max(from, to) + 1
      );
      const selected = new Set(state.selected);
      range.forEach((filename) => selected.add(filename));
      return { ...state, selected };
    }
    case "selectAll":
      return { ...state, selected: new Set(state.scope), anchor: undefined };
    case "clear":
      return { ...state, selected: new Set(), anchor: undefined };
    case "exclude": {
      const excluded = new Set(action.filenames);
      return {
        ...state,
        scope: state.scope.filter((f) => !excluded.has(f)),
        selected: new Set(
          Array.from(state.selected).filter((f) => !excluded.has(f))
        ),
        anchor:
          state.anchor !== undefined && excluded.has(state.anchor)
            ? undefined
            : state.anchor,
      };
    }
  }
}
