import { cn } from "@/lib/cn";

/** A placeholder block that breathes while its content is read. Server-renderable: no hooks, no handlers. */
export function Skeleton({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={cn("placeholder rounded-md bg-surface-2", className)}
      style={style}
      aria-hidden
    />
  );
}
