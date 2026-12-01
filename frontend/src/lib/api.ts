import type {
  CreatePasteRequest,
  EncryptedPasteEnvelope,
  ExpirationOption,
} from "@/types/paste";
import { deriveAccessToken, fromBase64Url } from "@/lib/crypto";

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "";
const IDB_NAME = "zerobin_local_demo";
const IDB_STORE = "pastes";

export function isRemoteApiConfigured(): boolean {
  return Boolean(API_BASE_URL);
}

export function computeExpiresAt(option: ExpirationOption): string | null {
  const now = Date.now();
  const durations: Record<Exclude<ExpirationOption, "never">, number> = {
    "10m": 10 * 60 * 1000,
    "1h": 60 * 60 * 1000,
    "24h": 24 * 60 * 60 * 1000,
    "7d": 7 * 24 * 60 * 60 * 1000,
    "30d": 30 * 24 * 60 * 60 * 1000,
  };
  if (option === "never") return null;
  return new Date(now + durations[option]).toISOString();
}

async function pasteID(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", fromBase64Url(token).buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest).slice(0, 16), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

function openLocalDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbPut(envelope: EncryptedPasteEnvelope): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(envelope);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGet(id: string): Promise<EncryptedPasteEnvelope | null> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(id);
    req.onsuccess = () =>
      resolve((req.result as EncryptedPasteEnvelope | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(id: string): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Send ONLY the already-encrypted envelope to the server (or local IndexedDB demo store).
 */
export async function createPaste(
  req: CreatePasteRequest,
  urlKey: string
): Promise<EncryptedPasteEnvelope> {
  const token = await deriveAccessToken(urlKey);
  if (API_BASE_URL) {
    const body = JSON.stringify(req);
    if (new Blob([body]).size > 4_400_000) {
      throw new Error("El contenido cifrado es demasiado grande. Reduce el texto.");
    }
    const res = await fetch(`${API_BASE_URL}/api/pastes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body,
    });
    if (!res.ok) {
      throw new Error(`Error del servidor (${res.status}) al guardar el paste.`);
    }
    return (await res.json()) as EncryptedPasteEnvelope;
  }

  const envelope: EncryptedPasteEnvelope = {
    id: await pasteID(token),
    iv: req.iv,
    ciphertext: req.ciphertext,
    salt: req.salt,
    hasPassword: req.hasPassword,
    expiresAt: req.expiresAt,
    burnAfterReading: req.burnAfterReading,
    createdAt: new Date().toISOString(),
  };

  await idbPut(envelope);
  return envelope;
}

/**
 * Fetch an encrypted paste envelope by ID.
 * Note: for burnAfterReading in local demo mode, deletion happens after successful decryption
 * (or on fetch if no password, mirroring server behavior).
 */
export async function getPaste(id: string, urlKey: string): Promise<EncryptedPasteEnvelope | null> {
  let token: string;
  try {
    token = await deriveAccessToken(urlKey);
  } catch {
    return null;
  }
  if (API_BASE_URL) {
    const res = await fetch(`${API_BASE_URL}/api/pastes/${encodeURIComponent(id)}`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 404 || res.status === 410) {
      return null;
    }
    if (!res.ok) {
      throw new Error(`Error del servidor (${res.status}) al obtener el paste.`);
    }
    return (await res.json()) as EncryptedPasteEnvelope;
  }

  if (id !== await pasteID(token)) return null;
  const envelope = await idbGet(id);
  if (!envelope) return null;

  if (envelope.expiresAt && new Date(envelope.expiresAt).getTime() <= Date.now()) {
    await idbDelete(id);
    return null;
  }

  return envelope;
}

export async function deletePaste(id: string, urlKey: string): Promise<void> {
  const token = await deriveAccessToken(urlKey);
  if (API_BASE_URL) {
    const res = await fetch(`${API_BASE_URL}/api/pastes/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error("No se pudo eliminar el paste.");
    return;
  }
  if (id !== await pasteID(token)) throw new Error("No se pudo eliminar el paste.");
  await idbDelete(id);
}
