"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import { cn } from "@/lib/cn";

const TEXTAREA_CLASS =
  "w-full resize-none rounded-md border border-border-control bg-surface px-3.5 py-2.5 text-sm leading-relaxed text-text placeholder:text-muted transition-quiet focus:border-accent-dim focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** When true, the textarea auto-grows to fit its content. */
  autoGrow?: boolean;
}

/** Makes a field as tall as its text. */
function fit(field: HTMLTextAreaElement): void {
  // Measuring takes the height away for a moment. A panel scrolled past what is
  // then left jumps up, and does not come back on its own.
  let panel = field.parentElement;
  while (panel && panel.scrollTop === 0) panel = panel.parentElement;
  const scrolled = panel?.scrollTop ?? 0;

  field.style.height = "auto";
  const borders = field.offsetHeight - field.clientHeight;
  field.style.height = `${field.scrollHeight + borders}px`;
  if (panel) panel.scrollTop = scrolled;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, autoGrow = false, rows = 3, value, ...props }, ref) => {
    const fieldRef = useRef<HTMLTextAreaElement>(null);
    useImperativeHandle(ref, () => fieldRef.current!);

    // By value rather than on input: a note opened for reading has to be shown
    // whole as well, and undo changes it without a keystroke.
    useLayoutEffect(() => {
      if (autoGrow && fieldRef.current) fit(fieldRef.current);
    }, [autoGrow, value]);

    // A narrower field needs more lines for the same text.
    useEffect(() => {
      const field = fieldRef.current;
      if (!autoGrow || !field || typeof ResizeObserver === "undefined") return;
      let width = field.clientWidth;
      const observer = new ResizeObserver(() => {
        if (field.clientWidth === width) return;
        width = field.clientWidth;
        fit(field);
      });
      observer.observe(field);
      return () => observer.disconnect();
    }, [autoGrow]);

    return (
      <textarea
        ref={fieldRef}
        rows={rows}
        value={value}
        className={cn(TEXTAREA_CLASS, className)}
        {...props}
      />
    );
  },
);

Textarea.displayName = "Textarea";
