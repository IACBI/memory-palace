/**
 * Case and accent folding for matching text a reader typed against text they
 * wrote earlier.
 *
 * `toLowerCase()` alone is wrong for Turkish in both directions. `I` lowers to
 * `i`, never to `ı`, so "ışık" could not find "Işık"; and `İ` lowers to *two*
 * code units, so every highlight after it landed one character late. Folding
 * is for comparison only — never store or display the result.
 */
export interface FoldedText {
  text: string;
  /**
   * Maps a `[start, end)` slice of `text` back onto the original string, whose
   * length can differ.
   */
  toSource: (start: number, end: number) => { start: number; end: number };
}

const ASCII = /^[\x00-\x7f]*$/;

/** A character with the combining marks typed after it, or stray marks. */
const CLUSTER = /\P{M}\p{M}*|\p{M}+/gu;

/** Text repeats a few dozen distinct characters; normalising each is not free. */
const foldedClusters = new Map<string, string>();
const CLUSTER_CACHE_MAX = 4096;

function foldCluster(cluster: string): string {
  const cached = foldedClusters.get(cluster);
  if (cached !== undefined) return cached;

  const folded = cluster
    .normalize("NFD")
    // Latin, Greek and Cyrillic accents only. Stripping every mark would also
    // take Japanese voicing and Devanagari vowels, which are not decoration.
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/ς/g, "σ");

  if (foldedClusters.size >= CLUSTER_CACHE_MAX) foldedClusters.clear();
  foldedClusters.set(cluster, folded);
  return folded;
}

/** Folds `text` for comparison. See {@link FoldedText}. */
export function foldText(text: string): string {
  return ASCII.test(text)
    ? text.toLowerCase()
    : text.replace(CLUSTER, foldCluster);
}

/** {@link foldText}, keeping the way back to the original's indices. */
export function foldWithSource(text: string): FoldedText {
  if (ASCII.test(text)) {
    return {
      text: text.toLowerCase(),
      toSource: (start, end) => ({ start, end }),
    };
  }

  let folded = "";
  const starts: number[] = [];
  const ends: number[] = [];
  for (const { 0: cluster, index } of text.matchAll(CLUSTER)) {
    const piece = foldCluster(cluster);
    folded += piece;
    for (let i = 0; i < piece.length; i += 1) {
      starts.push(index);
      ends.push(index + cluster.length);
    }
  }
  return {
    text: folded,
    toSource: (start, end) => ({ start: starts[start], end: ends[end - 1] }),
  };
}

/**
 * Lowercases text that will be *stored*, such as a tag.
 *
 * Accents survive; only the stray combining dot `İ` leaves behind does not.
 */
export function toStoredLowerCase(text: string): string {
  return text.normalize("NFC").replace(/İ/g, "i").toLowerCase();
}
