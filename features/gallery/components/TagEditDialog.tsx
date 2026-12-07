"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { tagsInUse } from "../model/image";
import type { MetadataChange } from "../model/metadata";
import { normalizeTag } from "../model/tag";
import { useGalleryData } from "../client/providers/GalleryDataProvider";

export interface TagEditDialogProps {
  filenames: readonly string[];
  onClose(): void;
}

/** How a tag is assigned across the images being edited. */
type TagAssignment = "all" | "some" | "none";

/**
 * Sets and unsets tags on the named images, one tag per click.
 *
 * Every tag in the gallery is offered. Clicking a tag assigned to all of the
 * images removes it from them; clicking any other tag adds it to all of them.
 * Each click is applied on the server at once; there is nothing to save.
 */
export default function TagEditDialog({
  filenames,
  onClose,
}: TagEditDialogProps): JSX.Element {
  const { state, isUpdating, updateMetadata } = useGalleryData();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [failure, setFailure] = useState<{
    message: string;
    change: MetadataChange;
  }>();

  useEffect(() => {
    if (dialog.current?.open == false) {
      dialog.current.showModal();
    }
  }, []);

  const images = state.status == "ready" ? state.images : [];
  const tags = useMemo(() => tagsInUse(images), [images]);
  const targets = images.filter((image) => filenames.includes(image.filename));

  const assignmentOf = (tag: string): TagAssignment => {
    const tagged = targets.filter((image) => image.metadata.tags.includes(tag));
    return tagged.length == 0
      ? "none"
      : tagged.length == targets.length
        ? "all"
        : "some";
  };

  const typed = normalizeTag(query);
  const shown =
    typed === undefined
      ? tags
      : tags.filter((tag) => tag.toLowerCase().includes(typed.toLowerCase()));
  const isNew = typed !== undefined && !tags.includes(typed);
  const disabled = isUpdating || targets.length == 0;

  /** Resolves whether the change was applied. */
  const apply = async (change: MetadataChange): Promise<boolean> => {
    setFailure(undefined);
    try {
      await updateMetadata(filenames, change);
      return true;
    } catch (error) {
      setFailure({ message: (error as Error).message, change });
      return false;
    }
  };

  const setTyped = async () => {
    if (typed !== undefined && (await apply({ tags: { add: [typed] } }))) {
      setQuery("");
    }
  };

  return (
    <dialog ref={dialog} className="modal" onClose={onClose}>
      <div className={clsx("modal-box", "flex", "flex-col", "gap-3")}>
        <form method="dialog">
          <button
            aria-label="Close"
            className={clsx(
              ["btn", "btn-sm", "btn-circle", "btn-ghost"],
              ["absolute", "right-2", "top-2"]
            )}
          >
            ✕
          </button>
        </form>
        <h3 className={clsx("flex", "items-center", "gap-2", "font-bold")}>
          Tags
          {isUpdating && (
            <span className="loading loading-spinner loading-xs" />
          )}
        </h3>
        <form
          className={clsx("flex", "gap-2")}
          onSubmit={(e) => {
            e.preventDefault();
            setTyped();
          }}
        >
          <input
            autoFocus
            type="text"
            aria-label="Search or create a tag"
            placeholder="Search or create a tag"
            className={clsx("input", "input-bordered", "input-sm", "grow")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {isNew && (
            <button
              type="submit"
              className={clsx("btn", "btn-sm", "btn-primary")}
              disabled={disabled}
            >
              Create
            </button>
          )}
        </form>
        {failure !== undefined && (
          <div role="alert" className={clsx("alert", "alert-error", "text-sm")}>
            <span>{failure.message}</span>
            <button
              className={clsx("btn", "btn-sm")}
              disabled={disabled}
              onClick={() => apply(failure.change)}
            >
              Retry
            </button>
          </div>
        )}
        {targets.length == 0 ? (
          <p className="text-sm">The image is no longer in the gallery.</p>
        ) : tags.length == 0 ? (
          <p className={clsx("text-sm", "opacity-70")}>No tags yet.</p>
        ) : (
          <ul className={clsx("max-h-72", "overflow-y-auto")}>
            {shown.map((tag) => {
              const assignment = assignmentOf(tag);
              return (
                <li key={tag}>
                  <label
                    className={clsx(
                      ["label", "cursor-pointer", "justify-start", "gap-3"]
                    )}
                  >
                    <input
                      type="checkbox"
                      className={clsx("checkbox", "checkbox-sm")}
                      checked={assignment == "all"}
                      ref={(el) => {
                        if (el != null) {
                          el.indeterminate = assignment == "some";
                        }
                      }}
                      disabled={disabled}
                      onChange={() =>
                        apply(
                          assignment == "all"
                            ? { tags: { remove: [tag] } }
                            : { tags: { add: [tag] } }
                        )
                      }
                    />
                    <span className={clsx("label-text", "break-all")}>
                      {tag}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <form method="dialog" className="modal-backdrop">
        <button>close</button>
      </form>
    </dialog>
  );
}
