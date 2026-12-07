"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { summarizeTags, type TagSummary } from "../model/image";
import { withTagPatch } from "../model/filter";
import { validateTagRename, type TagPatch } from "../model/tag";
import {
  GalleryChangeUnavailableError,
  useGalleryData,
} from "../client/providers/GalleryDataProvider";
import { useGalleryBrowsing } from "../client/providers/GalleryBrowsingProvider";
import UnconfirmedGalleryAlert from "./UnconfirmedGalleryAlert";

export interface TagManageDialogProps {
  onClose(): void;
}

/** A tag being renamed and what has been typed. */
interface Renaming {
  tag: string;
  typed: string;
}

/**
 * A tag change that was not applied, or whose outcome is unknown, and what
 * the user should know about it. It names the change itself, so it stays
 * meaningful when the tag is no longer listed.
 */
interface UnappliedChange {
  patch: TagPatch;
  message: string;
}

/**
 * Renames and deletes tags across the whole gallery.
 *
 * Every tag in the gallery is listed with the number of images that have it,
 * whatever is browsed. A rename or delete committed by the server is carried
 * over to the filter being browsed, so it keeps naming the same images.
 *
 * A change not known to be applied is told above the tags, not in the row of
 * its tag, which a reload may have taken away. While the gallery is
 * unconfirmed, it can be reloaded from here, and no change is accepted.
 */
export default function TagManageDialog({
  onClose,
}: TagManageDialogProps): JSX.Element {
  const { state, isUpdating, canChange, renameTag, deleteTag } =
    useGalleryData();
  const { updateFilter } = useGalleryBrowsing();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<Renaming>();
  const [deleting, setDeleting] = useState<string>();
  const [unapplied, setUnapplied] = useState<UnappliedChange>();

  useEffect(() => {
    if (dialog.current?.open == false) {
      dialog.current.showModal();
    }
  }, []);

  const images = state.status == "ready" ? state.images : undefined;
  const summaries = useMemo(
    () => (images === undefined ? [] : summarizeTags(images)),
    [images]
  );
  const names = summaries.map((summary) => summary.name);
  const q = query.trim().toLowerCase();
  const shown =
    q == ""
      ? summaries
      : summaries.filter((summary) => summary.name.toLowerCase().includes(q));
  const confirming = summaries.find((summary) => summary.name == deleting);

  /**
   * Applies the patch, then carries it over to the filter browsed by then.
   * Resolves whether it was applied; when not, or when it is unknown, tells
   * why if the user should know.
   */
  const apply = async (patch: TagPatch): Promise<boolean> => {
    if (!canChange) {
      return false;
    }
    setUnapplied(undefined);
    try {
      await (patch.operation == "rename"
        ? renameTag(patch.from, patch.to)
        : deleteTag(patch.tag));
    } catch (error) {
      // A change refused before reaching the server (e.g. by a click racing
      // a running change) did not fail; the state explains why.
      if (!(error instanceof GalleryChangeUnavailableError)) {
        setUnapplied({ patch, message: (error as Error).message });
      }
      return false;
    }
    updateFilter((filter) => withTagPatch(filter, patch));
    return true;
  };

  // Save, Enter and Retry all go through `rename`.
  const rename = async () => {
    if (renaming === undefined || !canChange) {
      return;
    }
    const { tag, typed } = renaming;
    const validation = validateTagRename(tag, typed, names);
    if (validation.status == "unchanged") {
      setRenaming(undefined);
      return;
    }
    if (validation.status == "invalid") {
      return;
    }
    const applied = await apply({ operation: "rename", from: tag, to: validation.to });
    // Keeps what was typed unless applied, and leaves alone a rename started
    // or cancelled meanwhile.
    if (applied) {
      setRenaming((current) => (current?.tag == tag ? undefined : current));
    }
  };

  const remove = async () => {
    if (deleting === undefined || !canChange) {
      return;
    }
    const tag = deleting;
    if (await apply({ operation: "delete", tag })) {
      setDeleting((current) => (current == tag ? undefined : current));
    }
  };

  const unappliedRename =
    unapplied?.patch.operation == "rename" ? unapplied.patch : undefined;

  return (
    <dialog ref={dialog} className="modal" onClose={onClose}>
      <div
        className={clsx(
          ["modal-box", "w-11/12", "max-w-lg", "p-4", "sm:p-6"],
          ["flex", "flex-col", "gap-3"]
        )}
      >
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
          Manage tags
          {isUpdating && <span className="loading loading-spinner loading-xs" />}
        </h3>
        {unapplied !== undefined && (
          <UnappliedChangeAlert
            change={unapplied}
            onDismiss={() => setUnapplied(undefined)}
          />
        )}
        <UnconfirmedGalleryAlert inline />
        {confirming !== undefined ? (
          <DeleteConfirmation
            summary={confirming}
            failed={
              unapplied?.patch.operation == "delete" &&
              unapplied.patch.tag == confirming.name
            }
            disabled={!canChange}
            onConfirm={remove}
            onCancel={() => setDeleting(undefined)}
          />
        ) : (
          <>
            <input
              autoFocus
              type="search"
              aria-label="Search tags"
              placeholder="Search tags"
              className={clsx("input", "input-bordered", "input-sm")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {summaries.length == 0 ? (
              <p className={clsx("text-sm", "opacity-70")}>No tags yet.</p>
            ) : shown.length == 0 ? (
              <p className={clsx("text-sm", "opacity-70")}>No matching tags.</p>
            ) : (
              <ul
                aria-label="Tags"
                className={clsx(
                  ["max-h-[60vh]", "overflow-y-auto"],
                  ["divide-y", "divide-base-content/10"]
                )}
              >
                {shown.map((summary) => (
                  <li key={summary.name} className="py-2">
                    {renaming?.tag == summary.name ? (
                      <RenameForm
                        renaming={renaming}
                        failedTo={
                          unappliedRename?.from == renaming.tag
                            ? unappliedRename.to
                            : undefined
                        }
                        existing={names}
                        disabled={!canChange}
                        onType={(typed) =>
                          setRenaming({ tag: summary.name, typed })
                        }
                        onSave={rename}
                        onCancel={() => setRenaming(undefined)}
                      />
                    ) : (
                      <TagRow
                        summary={summary}
                        disabled={!canChange}
                        onRename={() => {
                          setDeleting(undefined);
                          setRenaming({ tag: summary.name, typed: summary.name });
                        }}
                        onDelete={() => {
                          setRenaming(undefined);
                          setDeleting(summary.name);
                        }}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <form method="dialog" className="modal-backdrop">
        <button>close</button>
      </form>
    </dialog>
  );
}

const imagesText = (count: number) =>
  count == 1 ? "1 image" : `${count} images`;

function UnappliedChangeAlert({
  change: { patch, message },
  onDismiss,
}: {
  change: UnappliedChange;
  onDismiss(): void;
}): JSX.Element {
  return (
    <div role="alert" className={clsx("alert", "alert-error", "text-sm")}>
      <span className="break-words">
        <span className="font-bold">
          {patch.operation == "rename"
            ? `Renaming "${patch.from}" to "${patch.to}"`
            : `Removing "${patch.tag}"`}
        </span>
        : {message}
      </span>
      <button
        aria-label="Dismiss"
        className={clsx("btn", "btn-ghost", "btn-xs")}
        onClick={onDismiss}
      >
        ✕
      </button>
    </div>
  );
}

function TagRow({
  summary,
  disabled,
  onRename,
  onDelete,
}: {
  summary: TagSummary;
  disabled: boolean;
  onRename(): void;
  onDelete(): void;
}): JSX.Element {
  return (
    <div className={clsx("flex", "items-center", "gap-2")}>
      <span className={clsx("min-w-0", "grow", "break-all")}>
        {summary.name}
      </span>
      <span
        aria-label={imagesText(summary.imageCount)}
        className={clsx("badge", "badge-ghost", "shrink-0", "tabular-nums")}
      >
        {summary.imageCount}
      </span>
      <button
        aria-label={`Rename ${summary.name}`}
        className={clsx("btn", "btn-ghost", "btn-xs", "shrink-0")}
        disabled={disabled}
        onClick={onRename}
      >
        Rename
      </button>
      <button
        aria-label={`Delete ${summary.name}`}
        className={clsx("btn", "btn-ghost", "btn-xs", "shrink-0", "text-error")}
        disabled={disabled}
        onClick={onDelete}
      >
        Delete
      </button>
    </div>
  );
}

/**
 * Edits the name of a tag in its row, showing what is wrong with the name
 * typed as it is typed. Saving offers a retry while the name typed is the one
 * last tried without being applied (`failedTo`).
 */
function RenameForm({
  renaming,
  failedTo,
  existing,
  disabled,
  onType,
  onSave,
  onCancel,
}: {
  renaming: Renaming;
  failedTo?: string;
  existing: readonly string[];
  disabled: boolean;
  onType(typed: string): void;
  onSave(): void;
  onCancel(): void;
}): JSX.Element {
  const validation = validateTagRename(renaming.tag, renaming.typed, existing);
  const problem = validation.status == "invalid" ? validation.reason : undefined;

  return (
    <form
      className={clsx("flex", "flex-col", "gap-1")}
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <div className={clsx("flex", "flex-wrap", "items-center", "gap-2")}>
        <input
          autoFocus
          type="text"
          aria-label={`New name for ${renaming.tag}`}
          aria-invalid={problem !== undefined}
          className={clsx(
            ["input", "input-bordered", "input-sm", "min-w-0", "grow"],
            problem !== undefined && "input-error"
          )}
          value={renaming.typed}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => {
            // Escape leaves the rename, not the dialog.
            if (e.key == "Escape") {
              e.preventDefault();
              onCancel();
            }
          }}
        />
        <div className={clsx("flex", "shrink-0", "gap-2")}>
          <button
            type="submit"
            className={clsx("btn", "btn-primary", "btn-sm")}
            disabled={disabled || validation.status == "invalid"}
          >
            {validation.status == "rename" && validation.to == failedTo
              ? "Retry"
              : "Save"}
          </button>
          <button
            type="button"
            className={clsx("btn", "btn-ghost", "btn-sm")}
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </div>
      {problem !== undefined && (
        <p role="alert" className={clsx("text-sm", "text-error", "break-words")}>
          {problem}
        </p>
      )}
    </form>
  );
}

function DeleteConfirmation({
  summary,
  failed,
  disabled,
  onConfirm,
  onCancel,
}: {
  summary: TagSummary;
  failed: boolean;
  disabled: boolean;
  onConfirm(): void;
  onCancel(): void;
}): JSX.Element {
  return (
    <div className={clsx("flex", "flex-col", "gap-3")}>
      <p className="break-words">
        Remove &quot;{summary.name}&quot; from {imagesText(summary.imageCount)}?
        This does not delete the images.
      </p>
      <div className={clsx("flex", "justify-end", "gap-2")}>
        <button className={clsx("btn", "btn-ghost", "btn-sm")} onClick={onCancel}>
          Cancel
        </button>
        <button
          autoFocus
          className={clsx("btn", "btn-error", "btn-sm")}
          disabled={disabled}
          onClick={onConfirm}
        >
          {failed ? "Retry" : "Remove"}
        </button>
      </div>
    </div>
  );
}
