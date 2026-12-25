import { cn } from "@/lib/cn";

/** A quiet raised surface. Server-renderable — no hooks, no handlers. */
export function Card({
  className,
  children,
  ...props
}: {
  className?: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border-hair bg-surface transition-quiet",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
