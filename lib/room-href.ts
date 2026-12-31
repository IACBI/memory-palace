/** The address of a room. An imported palace can hold any text as an id. */
export function roomHref(id: string): string {
  return `/room?r=${encodeURIComponent(id)}`;
}
