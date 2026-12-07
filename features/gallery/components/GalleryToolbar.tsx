"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { tagsInUse } from "../model/image";
import { isFiltering, NO_FILTER, type GalleryFilter } from "../model/filter";
import { useGalleryData } from "../client/providers/GalleryDataProvider";
import { useGalleryBrowsing } from "../client/providers/GalleryBrowsingProvider";
import { useGallerySelection } from "../client/providers/GallerySelectionProvider";
import SelectionToolbar from "./SelectionToolbar";
import TagManageDialog from "./TagManageDialog";

/**
 * The header of the list: chooses which images are browsed and tells how many
 * of them are shown. It stays at the top of the screen while scrolling, over
 * the images, which show through it.
 *
 * Browsing, it changes the filter (the URL) and opens the management of the
 * tags of the whole gallery. Selecting, it offers the selection and its
 * editing instead, and neither the filter nor the tags can be managed.
 */
export default function GalleryToolbar(): JSX.Element {
  const { state } = useGalleryData();
  const { filter, filteredImages, updateFilter } = useGalleryBrowsing();
  const selection = useGallerySelection();
  const images = state.status == "ready" ? state.images : undefined;
  const [managingTags, setManagingTags] = useState(false);

  const toggleTag = (tag: string) =>
    updateFilter((f) => ({
      ...f,
      tags: f.tags.includes(tag)
        ? f.tags.filter((t) => t != tag)
        : [...f.tags, tag],
    }));
  // Removing is not toggling: repeated before the URL shows the first one, it
  // still leaves the tag out.
  const removeTag = (tag: string) =>
    updateFilter((f) => ({ ...f, tags: f.tags.filter((t) => t != tag) }));

  return (
    <header
      className={clsx(
        ["sticky", "top-0", "z-20", "h-14", "px-2"],
        ["flex", "items-center", "gap-2"],
        ["bg-base-100/70", "backdrop-blur-md"],
        ["border-b", "border-base-content/10"]
      )}
    >
      {selection.active ? (
        <SelectionToolbar />
      ) : (
        <>
          <TagFilterMenu
            tags={images === undefined ? [] : tagsInUse(images)}
            filter={filter}
            onToggleTag={toggleTag}
            onChangeTagMatch={(tagMatch) =>
              updateFilter((f) => ({ ...f, tagMatch }))
            }
            onToggleUntagged={() =>
              updateFilter((f) => ({ ...f, includeUntagged: !f.includeUntagged }))
            }
            onManageTags={() => setManagingTags(true)}
          />
          {managingTags && (
            <TagManageDialog onClose={() => setManagingTags(false)} />
          )}
          <button
            aria-pressed={filter.favoriteOnly}
            className={clsx(
              ["btn", "btn-sm", "shrink-0"],
              filter.favoriteOnly ? "btn-warning" : "btn-ghost"
            )}
            onClick={() =>
              updateFilter((f) => ({ ...f, favoriteOnly: !f.favoriteOnly }))
            }
          >
            ★<span className={clsx("hidden", "sm:inline")}>Favorites</span>
          </button>
          <ul
            aria-label="Active filters"
            className={clsx(
              ["flex", "min-w-0", "grow", "items-center", "gap-1"],
              ["overflow-x-auto", "whitespace-nowrap"]
            )}
          >
            {filter.favoriteOnly && (
              <FilterChip
                label="Favorites"
                onRemove={() => updateFilter((f) => ({ ...f, favoriteOnly: false }))}
              />
            )}
            {filter.tags.map((tag, i) => (
              <FilterChip
                key={tag}
                conjunction={i > 0 ? filter.tagMatch : undefined}
                label={tag}
                onRemove={() => removeTag(tag)}
              />
            ))}
            {filter.includeUntagged && (
              <FilterChip
                conjunction={filter.tags.length > 0 ? "or" : undefined}
                label="Untagged"
                italic
                onRemove={() =>
                  updateFilter((f) => ({ ...f, includeUntagged: false }))
                }
              />
            )}
          </ul>
          {images !== undefined && (
            <span
              aria-label={`Showing ${filteredImages.length} of ${images.length} images`}
              className={clsx("shrink-0", "text-sm", "tabular-nums", "opacity-70")}
            >
              {filteredImages.length} / {images.length}
            </span>
          )}
          {isFiltering(filter) && (
            <button
              className={clsx("btn", "btn-ghost", "btn-sm", "shrink-0")}
              onClick={() => updateFilter(() => NO_FILTER)}
            >
              Clear
            </button>
          )}
          <button
            className={clsx("btn", "btn-ghost", "btn-sm", "shrink-0")}
            disabled={!selection.canStart}
            onClick={selection.start}
          >
            Select
          </button>
        </>
      )}
    </header>
  );
}

/** A condition of the filter, joined to the previous one by `conjunction`. */
function FilterChip({
  label,
  onRemove,
  conjunction,
  italic = false,
}: {
  label: string;
  onRemove(): void;
  conjunction?: string;
  italic?: boolean;
}): JSX.Element {
  return (
    <li className={clsx("flex", "items-center", "gap-1")}>
      {conjunction !== undefined && (
        <span className={clsx("text-xs", "uppercase", "opacity-60")}>
          {conjunction}
        </span>
      )}
      <span
        className={clsx(
          ["badge", "badge-neutral", "gap-1", "max-w-[10rem]"],
          italic && "italic"
        )}
      >
        <span className="truncate">{label}</span>
        <button
          aria-label={`Remove filter ${label}`}
          className={clsx("opacity-70", "hover:opacity-100")}
          onClick={onRemove}
        >
          ✕
        </button>
      </span>
    </li>
  );
}

/**
 * The tag condition: which tags, how they combine, and whether untagged
 * images match. Every tag in the gallery is offered, whatever is shown.
 */
function TagFilterMenu({
  tags,
  filter,
  onToggleTag,
  onChangeTagMatch,
  onToggleUntagged,
  onManageTags,
}: {
  tags: readonly string[];
  filter: GalleryFilter;
  onToggleTag(tag: string): void;
  onChangeTagMatch(tagMatch: GalleryFilter["tagMatch"]): void;
  onToggleUntagged(): void;
  onManageTags(): void;
}): JSX.Element {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q == "" ? tags : tags.filter((tag) => tag.toLowerCase().includes(q));
  }, [tags, query]);
  const selected = filter.tags.length + (filter.includeUntagged ? 1 : 0);

  return (
    // Open while focus is within it (DaisyUI focus dropdown).
    <div className={clsx("dropdown", "shrink-0")}>
      <div
        tabIndex={0}
        role="button"
        className={clsx(
          ["btn", "btn-sm"],
          selected > 0 ? "btn-primary" : "btn-ghost"
        )}
      >
        # Tags
        {selected > 0 && <span className="badge badge-sm">{selected}</span>}
      </div>
      <div
        tabIndex={0}
        className={clsx(
          ["dropdown-content", "z-30", "mt-2", "p-3"],
          ["w-72", "max-w-[calc(100vw-1rem)]"],
          ["flex", "flex-col", "gap-2"],
          ["rounded-box", "bg-base-100", "shadow-lg"]
        )}
      >
        <input
          type="search"
          aria-label="Search tags"
          placeholder="Search tags"
          className={clsx("input", "input-bordered", "input-sm")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className={clsx("flex", "items-center", "justify-between")}>
          <span className={clsx("text-sm", "opacity-70")}>Match</span>
          <div className="join" role="group" aria-label="Match">
            {(["and", "or"] as const).map((match) => (
              <button
                key={match}
                aria-pressed={filter.tagMatch == match}
                className={clsx(
                  ["join-item", "btn", "btn-xs"],
                  filter.tagMatch == match && "btn-active"
                )}
                onClick={() => onChangeTagMatch(match)}
              >
                {match == "and" ? "All (AND)" : "Any (OR)"}
              </button>
            ))}
          </div>
        </div>
        <label
          className={clsx("label", "cursor-pointer", "justify-start", "gap-3")}
        >
          <input
            type="checkbox"
            className={clsx("checkbox", "checkbox-sm")}
            checked={filter.includeUntagged}
            onChange={onToggleUntagged}
          />
          <span className={clsx("label-text", "italic")}>Untagged</span>
        </label>
        <div className={clsx("divider", "my-0")} />
        {tags.length == 0 ? (
          <p className={clsx("text-sm", "opacity-70")}>No tags yet.</p>
        ) : shown.length == 0 ? (
          <p className={clsx("text-sm", "opacity-70")}>No matching tags.</p>
        ) : (
          <ul className={clsx("max-h-64", "overflow-y-auto")}>
            {shown.map((tag) => (
              <li key={tag}>
                <label
                  className={clsx(
                    ["label", "cursor-pointer", "justify-start", "gap-3"]
                  )}
                >
                  <input
                    type="checkbox"
                    className={clsx("checkbox", "checkbox-sm")}
                    checked={filter.tags.includes(tag)}
                    onChange={() => onToggleTag(tag)}
                  />
                  <span className={clsx("label-text", "break-all")}>{tag}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className={clsx("divider", "my-0")} />
        <button
          className={clsx("btn", "btn-ghost", "btn-sm", "justify-start")}
          onClick={(e) => {
            // Closes the menu, which stays open while focus is within it.
            e.currentTarget.blur();
            onManageTags();
          }}
        >
          Manage tags
        </button>
      </div>
    </div>
  );
}
