export interface PasteAttachment {
  id: string;
  name: string;
  type: string;
  size?: number;
  key: string;
  iv: string;
}

export type PasteFormat = "markdown" | "plain" | "code";

export type ExpirationOption =
  | "10m"
  | "1h"
  | "24h"
  | "7d"
  | "30d"
  | "never";

/**
 * Plaintext payload structure — ONLY ever exists in browser memory.
 * Serialized and encrypted with AES-256-GCM before leaving the client.
 */
export interface PastePayload {
  version: 2;
  title?: string;
  format: PasteFormat;
  language?: string;
  content: string;
  attachments?: PasteAttachment[];
}

/**
 * Encrypted envelope sent to and stored by the server.
 * Contains zero plaintext content, zero keys, zero passwords.
 */
export interface EncryptedPasteEnvelope {
  id: string;
  iv: string; // Base64URL (12 bytes)
  ciphertext: string; // Base64URL (AES-256-GCM encrypted PastePayload)
  salt?: string; // Base64URL (16 bytes), present only if password-protected
  hasPassword: boolean;
  expiresAt: string | null; // ISO timestamp or null
  burnAfterReading: boolean;
  createdAt: string; // ISO timestamp
}

export interface CreatePasteRequest {
  attachmentIds?: string[];
  iv: string;
  ciphertext: string;
  salt?: string;
  hasPassword: boolean;
  expiresAt: string | null;
  burnAfterReading: boolean;
}
