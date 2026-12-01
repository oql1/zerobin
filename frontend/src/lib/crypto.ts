import type { PastePayload } from "@/types/paste";

const PBKDF2_ITERATIONS = 150_000;
const HKDF_INFO = new TextEncoder().encode("ZeroBin-AES-256-GCM-v1");

/**
 * Encode a Uint8Array into a URL-safe Base64 string without padding.
 */
export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Decode a URL-safe Base64 string (with or without padding) into a Uint8Array.
 */
export function fromBase64Url(base64Url: string): Uint8Array {
  const padded =
    base64Url.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (base64Url.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function deriveAccessToken(urlKey: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(urlKey)) {
    throw new Error("El enlace no está disponible.");
  }
  const material = await crypto.subtle.importKey(
    "raw", fromBase64Url(urlKey).buffer as ArrayBuffer, "HKDF", false, ["deriveBits"]
  );
  const token = await crypto.subtle.deriveBits({
    name: "HKDF",
    hash: "SHA-256",
    salt: new Uint8Array(0),
    info: new TextEncoder().encode("ZeroBin share access v1"),
  }, material, 256);
  return toBase64Url(new Uint8Array(token));
}

/**
 * Derive an AES-256-GCM CryptoKey.
 * - Without password: uses the 256-bit URL hash key directly.
 * - With password: derives 256 bits from the password via PBKDF2-SHA256,
 *   concatenates with the 256-bit URL key, and derives the final AES-256-GCM key via HKDF-SHA256.
 *   This guarantees BOTH the URL hash key AND the password are required to decrypt.
 */
async function deriveAesKey(
  rawUrlKey: Uint8Array,
  password?: string,
  salt?: Uint8Array
): Promise<CryptoKey> {
  if (!password) {
    return crypto.subtle.importKey(
      "raw",
      rawUrlKey.buffer as ArrayBuffer,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  if (!salt || salt.length < 16) {
    throw new Error("Salt inválido para derivación de contraseña.");
  }

  const passwordBytes = new TextEncoder().encode(password);
  const passwordKey = await crypto.subtle.importKey(
    "raw",
    passwordBytes,
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const pbkdf2Bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    passwordKey,
    256
  );

  const combined = new Uint8Array(rawUrlKey.length + pbkdf2Bits.byteLength);
  combined.set(rawUrlKey, 0);
  combined.set(new Uint8Array(pbkdf2Bits), rawUrlKey.length);

  const hkdfKey = await crypto.subtle.importKey(
    "raw",
    combined.buffer as ArrayBuffer,
    "HKDF",
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: salt.buffer as ArrayBuffer,
      info: HKDF_INFO,
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export interface EncryptionResult {
  iv: string;
  ciphertext: string;
  salt?: string;
  hasPassword: boolean;
  /** Secret 256-bit key to place in URL #hash — NEVER sent to server */
  urlKey: string;
}

/**
 * Encrypt a PastePayload entirely in the browser using Web Crypto API (AES-256-GCM).
 */
export async function encryptPaste(
  payload: PastePayload,
  password?: string,
  urlKey = toBase64Url(crypto.getRandomValues(new Uint8Array(32)))
): Promise<EncryptionResult> {
  const rawUrlKey = fromBase64Url(urlKey);
  if (rawUrlKey.length !== 32) {
    throw new Error("La clave del paste debe tener 32 bytes.");
  }
  const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit GCM IV
  const trimmedPassword = password?.trim() ? password : undefined;
  const salt = trimmedPassword
    ? crypto.getRandomValues(new Uint8Array(16))
    : undefined;

  const aesKey = await deriveAesKey(rawUrlKey, trimmedPassword, salt);
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(payload));

  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    aesKey,
    plaintextBytes
  );

  return {
    iv: toBase64Url(iv),
    ciphertext: toBase64Url(new Uint8Array(encryptedBuffer)),
    salt: salt ? toBase64Url(salt) : undefined,
    hasPassword: Boolean(trimmedPassword),
    urlKey,
  };
}

/**
 * Decrypt an encrypted paste envelope using the URL #hash key and optional password.
 */
export async function decryptPaste(params: {
  iv: string;
  ciphertext: string;
  urlKey: string;
  salt?: string;
  password?: string;
}): Promise<PastePayload> {
  const rawUrlKey = fromBase64Url(params.urlKey);
  if (rawUrlKey.length !== 32) {
    throw new Error("La clave en el enlace es inválida o está incompleta.");
  }

  const iv = fromBase64Url(params.iv);
  const ciphertext = fromBase64Url(params.ciphertext);
  const salt = params.salt ? fromBase64Url(params.salt) : undefined;

  const aesKey = await deriveAesKey(rawUrlKey, params.password, salt);

  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    aesKey,
    ciphertext.buffer as ArrayBuffer
  );

  const json = new TextDecoder().decode(decryptedBuffer);
  const payload = JSON.parse(json) as PastePayload;
  if (payload.version !== 2) throw new Error("Formato de contenido no compatible.");
  return payload;
}
