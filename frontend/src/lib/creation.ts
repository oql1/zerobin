import type { PastePayload } from "@/types/paste";

let created: { id: string; payload: PastePayload } | null = null;

export function rememberCreatedPaste(id: string, payload: PastePayload): void {
  // Survives a reload during navigation, but is consumed by the first view in this tab.
  sessionStorage.setItem(`zerobin-created:${id}`, "1");
  created = { id, payload };
}

export function takeCreatedPaste(id: string): { isCreator: boolean; payload: PastePayload | null } {
  const storageKey = `zerobin-created:${id}`;
  let isCreator = false;
  try {
    isCreator = sessionStorage.getItem(storageKey) === "1";
    sessionStorage.removeItem(storageKey);
  } catch {
    // The paste remains accessible even when browser storage is disabled.
  }
  const payload = created?.id === id ? created.payload : null;
  if (payload) created = null;
  return { isCreator, payload };
}
