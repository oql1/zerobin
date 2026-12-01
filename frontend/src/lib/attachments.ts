import { deriveAccessToken, fromBase64Url, toBase64Url } from "@/lib/crypto";
import { API_BASE_URL } from "@/lib/api";
import type { PasteAttachment } from "@/types/paste";

export const MAX_ATTACHMENTS = 3;
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const GCM_TAG_BYTES = 16;

export async function attachmentsEnabled(): Promise<boolean> {
  if (!API_BASE_URL) return false;
  const response = await fetch(`${API_BASE_URL}/api/pastes/attachments`, { cache: "no-store" });
  return response.ok && (await response.json()).enabled === true;
}

export function validAttachmentSelection(files: File[]): boolean {
  return files.length <= MAX_ATTACHMENTS &&
    files.reduce((size, file) => size + file.size + GCM_TAG_BYTES, 0) <= MAX_ATTACHMENT_BYTES;
}

export async function uploadAttachments(files: File[], urlKey: string): Promise<PasteAttachment[]> {
  if (!files.length) return [];
  if (!validAttachmentSelection(files)) throw new Error("Puedes adjuntar hasta 3 archivos y 25 MiB en total.");
  const token = await deriveAccessToken(urlKey);
  const response = await fetch(`${API_BASE_URL}/api/pastes/attachments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sizes: files.map((file) => file.size + GCM_TAG_BYTES) }),
  });
  if (response.status === 429) throw new Error("El espacio para adjuntos está lleno. Inténtalo más tarde.");
  if (!response.ok) throw new Error("No se pudo preparar la subida de los adjuntos.");
  const uploads: { id: string; url: string }[] = await response.json();

  const attachments: PasteAttachment[] = [];
  for (const [index, file] of files.entries()) {
    const { id, url } = uploads[index];
    const rawKey = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
    const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, await file.arrayBuffer());
    const uploaded = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: encrypted,
    });
    if (!uploaded.ok) throw new Error(`No se pudo subir ${file.name}.`);
    attachments.push({ id, name: file.name, type: file.type, size: file.size, key: toBase64Url(rawKey), iv: toBase64Url(iv) });
  }
  return attachments;
}

export async function downloadAttachment(pasteId: string, file: PasteAttachment, urlKey: string): Promise<Blob> {
  const token = await deriveAccessToken(urlKey);
  const response = await fetch(`${API_BASE_URL}/api/pastes/${encodeURIComponent(pasteId)}/attachments/${encodeURIComponent(file.id)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("El adjunto no está disponible.");
  const { url } = await response.json() as { url: string };
  const download = await fetch(url, { cache: "no-store" });
  if (!download.ok) throw new Error("No se pudo descargar el adjunto.");
  const key = await crypto.subtle.importKey("raw", fromBase64Url(file.key).buffer as ArrayBuffer, "AES-GCM", false, ["decrypt"]);
  const iv = fromBase64Url(file.iv).buffer as ArrayBuffer;
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, await download.arrayBuffer());
  return new Blob([decrypted], { type: file.type || "application/octet-stream" });
}
