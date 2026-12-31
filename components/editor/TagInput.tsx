"use client";

import { useRef, useState } from "react";
import { Tag } from "@/components/ui/Tag";
import { foldText, toStoredLowerCase } from "@/lib/fold";
import { isComposingText } from "@/lib/shortcuts";

/** Tag editor: type + Enter to add, Backspace removes last, suggests existing. */
export function TagInput({
  value,
  onChange,
  suggestions,
  labelledBy,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  suggestions: string[];
  /** Id of the visible group heading that names this control. */
  labelledBy?: string;
}) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const add = (raw: string) => {
    const tag = toStoredLowerCase(raw.trim());
    if (!tag || value.includes(tag)) {
      setDraft("");
      return;
    }
    onChange([...value, tag]);
    setDraft("");
  };

  const remove = (tag: string) => {
    onChange(value.filter((t) => t !== tag));
    // The button that was pressed is about to disappear, and focus with it.
    inputRef.current?.focus();
  };

  const matches = suggestions
    .filter((s) => !value.includes(s))
    .filter((s) => (draft ? foldText(s).includes(foldText(draft)) : false))
    .slice(0, 6);

  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      // On the group, so that a suggestion can be reached with Tab before what
      // has been typed is taken for a tag of its own.
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) add(draft);
      }}
    >
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-md border border-border-control bg-surface px-2 py-1.5 focus-within:border-accent-dim">
        {value.map((tag) => (
          <Tag key={tag} onRemove={() => remove(tag)}>
            {tag}
          </Tag>
        ))}
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter also confirms an IME candidate; that one is not ours.
            if (e.key === "Enter" && !isComposingText(e.nativeEvent)) {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length > 0) {
              remove(value[value.length - 1]);
            }
          }}
          placeholder={value.length === 0 ? "Add tags…" : ""}
          className="min-w-24 flex-1 bg-transparent px-1 py-1.5 text-sm text-text placeholder:text-muted focus:outline-none"
          aria-label="Add a tag"
        />
      </div>
      {matches.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {matches.map((s) => (
            <button
              key={s}
              type="button"
              // Safari does not focus a button that is clicked, so focus would
              // leave the group and add the half-typed word first.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                add(s);
                inputRef.current?.focus();
              }}
              className="h-8 rounded-full border border-border-hair bg-surface-2 px-3 text-2xs text-muted transition-quiet hover:border-border-strong hover:text-text"
            >
              + {s}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
