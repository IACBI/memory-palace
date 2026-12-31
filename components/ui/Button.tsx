"use client";

import { forwardRef } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "ghost" | "danger";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-md font-sans text-nowrap font-medium tracking-tight transition-quiet active:translate-y-px focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45";

const VARIANTS: Record<Variant, string> = {
  /** The lit control. `shadow-spill` is the warm pool the accent throws. */
  primary: "bg-accent text-on-accent hover:bg-accent-hover hover:shadow-spill",
  ghost:
    "border border-border-strong bg-transparent text-text hover:border-accent-dim hover:bg-surface-2",
  danger:
    "border border-danger/35 bg-danger/10 text-danger hover:border-danger/60 hover:bg-danger/15",
};

/** One size, on the 44px touch floor. */
const SIZE = "h-11 px-4 text-sm";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "ghost", className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(BASE, VARIANTS[variant], SIZE, className)}
      {...props}
    />
  ),
);

Button.displayName = "Button";
