/** Hands the reader a file, without a server to serve it. */
export function downloadText(text: string, fileName: string): void {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Downloads a stored entry exactly as it is, readable or not.
 *
 * @returns Whether there was anything to download.
 */
export function downloadStored(key: string): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return false;
    const today = new Date().toISOString().slice(0, 10);
    downloadText(raw, `memory-palace-original-${today}.json`);
    return true;
  } catch {
    return false;
  }
}
