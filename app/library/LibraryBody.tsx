"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { useRoomMap } from "@/lib/hooks/use-room-map";
import { Search, LayoutGrid, Rows3, Pin, X } from "lucide-react";
import { usePalaceStore } from "@/lib/store";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useIncrementalList } from "@/lib/hooks/use-incremental-list";
import { LibrarySkeleton } from "@/components/skeletons/RouteSkeletons";
import { Select } from "@/components/ui/Select";
import { EmptyState } from "@/components/ui/EmptyState";
import { Highlight } from "@/components/ui/Highlight";
import { ObjectGlyph } from "@/components/objects/ObjectGlyph";
import { paletteColor } from "@/lib/palette";
import { cn } from "@/lib/cn";
import { OBJECT_TYPE_META, OBJECT_TYPES } from "@/lib/object-meta";
import { searchPalace } from "@/lib/search";
import { relativeTime } from "@/lib/activity-text";
import { byCreatedDesc, byTitle, byUpdatedDesc, pinnedFirst } from "@/lib/sort";
import type { KnowledgeObject, ObjectType } from "@/lib/types";

type SortKey = "updated" | "created" | "title" | "room";
type Layout = "list" | "grid";

const SORTS: { value: SortKey; label: string }[] = [
  { value: "updated", label: "Last updated" },
  { value: "created", label: "Recently created" },
  { value: "title", label: "Title A–Z" },
  { value: "room", label: "Room" },
];

/** Marks where the next page of results begins loading. */
function ListSentinel({
  onVisible,
}: {
  onVisible: (node: HTMLElement | null) => void;
}) {
  return (
    <div ref={onVisible} className="p-4 text-center text-xs text-muted">
      Loading more…
    </div>
  );
}

export function LibraryBody() {
  const hydrated = useHydrated();
  const objects = usePalaceStore((s) => s.objects);
  const rooms = usePalaceStore((s) => s.rooms);
  const openObject = usePalaceStore((s) => s.openObject);

  const [query, setQuery] = useState("");
  /**
   * The query the list is built from. The input stays on `query` so typing is
   * never held up by a re-sort of the whole library; React renders the results
   * behind it at low priority and drops that work when the next key lands.
   */
  const deferredQuery = useDeferredValue(query);
  const stale = deferredQuery !== query;
  const [roomFilter, setRoomFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<"all" | ObjectType>("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [sort, setSort] = useState<SortKey>("updated");
  const [layout, setLayout] = useState<Layout>("list");

  const roomById = useRoomMap(rooms);
  const allTags = useMemo(
    () => Array.from(new Set(objects.flatMap((o) => o.tags))).sort(),
    [objects],
  );

  // A room or tag can vanish while it is being filtered on. The select then
  // shows "All", so the list has to agree with it.
  const activeRoom = roomById.has(roomFilter) ? roomFilter : "all";
  const activeTag = allTags.includes(tagFilter) ? tagFilter : "all";

  const filtersActive =
    query.trim() !== "" ||
    activeRoom !== "all" ||
    typeFilter !== "all" ||
    activeTag !== "all";

  /**
   * Search hits keyed by object id, so the list can both filter on them and
   * mark the matched words in each title.
   */
  const matchesById = useMemo(() => {
    if (!deferredQuery.trim()) return null;
    return new Map(
      searchPalace(deferredQuery, rooms, objects).objects.map((r) => [
        r.object.id,
        r.matches,
      ]),
    );
  }, [deferredQuery, rooms, objects]);

  const filtered = useMemo(() => {
    let list = objects;

    if (matchesById) list = list.filter((o) => matchesById.has(o.id));
    if (activeRoom !== "all")
      list = list.filter((o) => o.roomId === activeRoom);
    if (typeFilter !== "all") list = list.filter((o) => o.type === typeFilter);
    if (activeTag !== "all")
      list = list.filter((o) => o.tags.includes(activeTag));

    const byRoom = (a: KnowledgeObject, b: KnowledgeObject) => {
      const roomA = roomById.get(a.roomId)?.name ?? "";
      const roomB = roomById.get(b.roomId)?.name ?? "";
      return roomA.localeCompare(roomB) || byTitle(a, b);
    };

    const order = {
      title: byTitle,
      created: byCreatedDesc,
      room: byRoom,
      updated: byUpdatedDesc,
    }[sort];

    return [...list].sort(pinnedFirst(order));
  }, [objects, matchesById, activeRoom, typeFilter, activeTag, sort, roomById]);

  // Long result sets render a page at a time as the reader scrolls. Reset by
  // what was asked for, not by the resulting array: that is a new one on every
  // edit, and editing the two-hundredth row threw the reader back to the first.
  const { limit, sentinelRef, hasMore } = useIncrementalList(
    filtered.length,
    JSON.stringify([deferredQuery, activeRoom, typeFilter, activeTag, sort]),
  );
  const visible = useMemo(() => filtered.slice(0, limit), [filtered, limit]);

  const clearFilters = () => {
    setQuery("");
    setRoomFilter("all");
    setTypeFilter("all");
    setTagFilter("all");
  };

  if (!hydrated) return <LibrarySkeleton />;

  return (
    <>
      <div className="mt-2 space-y-3">
        <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap sm:gap-3">
          <div className="col-span-2 flex h-11 min-w-55 items-center gap-2 rounded-md sm:flex-1 border border-border-control bg-surface px-3.5 transition-quiet focus-within:border-accent-dim">
            <Search
              size={16}
              strokeWidth={1.75}
              className="shrink-0 text-muted"
              aria-hidden
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search objects…"
              aria-label="Search objects"
              className="w-full bg-transparent text-sm text-text placeholder:text-muted focus:outline-none"
            />
          </div>

          <Select
            value={activeRoom}
            onChange={(e) => setRoomFilter(e.target.value)}
            aria-label="Filter by room"
            className="sm:w-44"
          >
            <option value="all">All rooms</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>

          <Select
            value={activeTag}
            onChange={(e) => setTagFilter(e.target.value)}
            aria-label="Filter by tag"
            className="sm:w-40"
          >
            <option value="all">All tags</option>
            {allTags.map((tag) => (
              <option key={tag} value={tag}>
                #{tag}
              </option>
            ))}
          </Select>

          <Select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            aria-label="Sort by"
            className="sm:w-44"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>

          <div
            role="group"
            aria-label="Layout"
            className="flex h-11 w-fit items-center gap-1 rounded-md border border-border-hair bg-surface p-1 max-sm:justify-self-end"
          >
            <button
              type="button"
              onClick={() => setLayout("list")}
              aria-label="List view"
              aria-pressed={layout === "list"}
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-sm transition-quiet",
                layout === "list"
                  ? "bg-surface-2 text-text"
                  : "text-muted hover:text-text",
              )}
            >
              <Rows3 size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setLayout("grid")}
              aria-label="Grid view"
              aria-pressed={layout === "grid"}
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-sm transition-quiet",
                layout === "grid"
                  ? "bg-surface-2 text-text"
                  : "text-muted hover:text-text",
              )}
            >
              <LayoutGrid size={15} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        </div>

        <div
          role="group"
          aria-label="Filter by type"
          className="flex flex-wrap items-center gap-1.5"
        >
          {(["all", ...OBJECT_TYPES] as const).map((t) => {
            const active = typeFilter === t;
            const label = t === "all" ? "All" : OBJECT_TYPE_META[t].label;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                aria-pressed={active}
                className={cn(
                  "h-9 rounded-full border px-3.5 text-xs transition-quiet",
                  active
                    ? "border-accent-dim bg-accent/12 text-text"
                    : "border-border-hair text-muted hover:border-border-strong hover:text-text",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1 text-xs text-muted">
          <span role="status" className="tabular">
            {filtered.length} {filtered.length === 1 ? "object" : "objects"}
            {filtersActive ? ` · filtered from ${objects.length}` : ""}
          </span>
          {filtersActive ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md px-2 text-muted transition-quiet hover:bg-surface-2 hover:text-text"
            >
              <X size={13} strokeWidth={1.75} aria-hidden /> Clear filters
            </button>
          ) : null}
        </div>
      </div>

      {/* Results run a keystroke behind the box while React catches up. Fade
          them rather than blanking them, so the page never flashes empty. */}
      <div
        aria-busy={stale}
        className={cn("transition-quiet", stale && "opacity-60")}
      >
        {filtered.length === 0 ? (
          <div className="mt-8">
            <EmptyState
              icon={Search}
              title="Nothing matches"
              hint="Try a different search or clear your filters."
            />
          </div>
        ) : layout === "list" ? (
          <div className="mt-4 overflow-hidden rounded-lg border border-border-hair">
            {visible.map((object) => {
              const room = roomById.get(object.roomId);
              const color = paletteColor(room?.palette);
              return (
                <button
                  key={object.id}
                  type="button"
                  onClick={() => openObject(object.id)}
                  className="flex min-h-14 w-full items-center gap-3 border-b border-border-hair bg-surface px-4 py-3 text-left transition-quiet last:border-0 hover:bg-surface-2"
                >
                  <ObjectGlyph
                    type={object.type}
                    palette={room?.palette}
                    size="md"
                  />
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="truncate text-sm text-text">
                      <Highlight
                        text={object.title}
                        ranges={matchesById?.get(object.id) ?? []}
                      />
                    </span>
                    {object.pinned ? (
                      <>
                        <Pin
                          size={12}
                          strokeWidth={1.75}
                          className="shrink-0 text-accent"
                          aria-hidden
                        />
                        <span className="sr-only">Pinned</span>
                      </>
                    ) : null}
                  </span>
                  <span className="hidden max-w-[30%] shrink-0 items-center gap-1.5 sm:flex">
                    {object.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="truncate rounded-full border border-border-hair bg-surface-2 px-2 py-0.5 text-2xs text-muted"
                      >
                        {tag}
                      </span>
                    ))}
                  </span>
                  <span className="hidden w-36 shrink-0 items-center gap-1.5 text-xs text-muted md:flex">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden
                    />
                    <span className="truncate">{room?.name ?? "—"}</span>
                  </span>
                  <time className="tabular min-w-16 shrink-0 text-right text-xs text-muted">
                    {relativeTime(object.updatedAt)}
                  </time>
                </button>
              );
            })}
            {hasMore ? <ListSentinel onVisible={sentinelRef} /> : null}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((object) => {
              const room = roomById.get(object.roomId);
              const color = paletteColor(room?.palette);
              return (
                <button
                  key={object.id}
                  type="button"
                  onClick={() => openObject(object.id)}
                  className="flex flex-col rounded-lg border border-border-hair bg-surface p-4 text-left transition-quiet hover:border-border-strong hover:bg-surface-2 hover:shadow-raise"
                  style={{
                    borderLeft: `3px solid ${color}`,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <ObjectGlyph
                      type={object.type}
                      palette={room?.palette}
                      size="md"
                    />
                    {object.pinned ? (
                      <>
                        <Pin
                          size={13}
                          strokeWidth={1.75}
                          className="text-accent"
                          aria-hidden
                        />
                        <span className="sr-only">Pinned</span>
                      </>
                    ) : null}
                  </div>
                  <h3 className="mt-2.5 line-clamp-2 font-display text-base leading-tight font-semibold tracking-tight text-text">
                    <Highlight
                      text={object.title}
                      ranges={matchesById?.get(object.id) ?? []}
                    />
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs text-muted">
                    {object.content}
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2 text-2xs text-muted">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                        aria-hidden
                      />
                      <span className="truncate">{room?.name ?? "—"}</span>
                    </span>
                    <time className="tabular shrink-0">
                      {relativeTime(object.updatedAt)}
                    </time>
                  </div>
                </button>
              );
            })}
            {hasMore ? <ListSentinel onVisible={sentinelRef} /> : null}
          </div>
        )}
      </div>
    </>
  );
}
