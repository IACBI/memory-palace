/**
 * The heading above a group of things.
 *
 * A small label and a rule that fades as it travels right, matching the one
 * under every page title. Server-renderable — no hooks, no handlers.
 */
export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-4">
      <h2 className="shrink-0 text-2xs font-medium tracking-[0.18em] text-muted uppercase">
        {children}
      </h2>
      <span
        className="h-px flex-1 bg-gradient-to-r from-border-strong to-transparent"
        aria-hidden
      />
    </div>
  );
}
