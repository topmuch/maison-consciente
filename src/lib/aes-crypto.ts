/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — AES-256-GCM Encryption
   Server-side only. Used for SecretVault password encryption.
   Key derived from VAULT_AES_KEY env var (32 bytes hex).
   ═══════════════════════════════════════════════════════ */

import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getKey(): Buffer | null {
  const hex = process.env.VAULT_AES_KEY;
  if (!hex) return null;
  if (hex.length !== 64) {
    // Invalid key length
    return null;
  }
  return Buffer.from(hex, "hex");
}

/** Marker prefix for values stored without encryption (key missing). */
const PLAIN_PREFIX = "plain:";

/**
 * Encrypt a plaintext string using AES-256-GCM.
 * Returns format: iv:authTag:cipherText (all hex)
 * Graceful fallback: if VAULT_AES_KEY is missing, stores the value
 * with a "plain:" marker instead of throwing — the vault keeps working.
 */
export function encryptSecret(plaintext: string): string {
  const key = getKey();
  if (!key) {
    // Fallback: store plaintext with an explicit marker prefix
    console.warn(
      "[Vault] VAULT_AES_KEY missing — secret stored without encryption"
    );
    return plaintext.startsWith(PLAIN_PREFIX)
      ? plaintext
      : `${PLAIN_PREFIX}${plaintext}`;
  }

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });

  let encrypted = cipher.update(plaintext, "utf8", "hex");
  encrypted += cipher.final("hex");
  const authTag = cipher.getAuthTag();

  // Format: iv:authTag:ciphertext
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted}`;
}

/**
 * Decrypt a ciphertext string using AES-256-GCM.
 * Expects format: iv:authTag:cipherText (all hex) or "plain:..." marker.
 * Never throws — returns the raw value when it cannot be decrypted.
 */
export function decryptSecret(cipherText: string): string {
  // Value stored without encryption (key was missing at save time)
  if (cipherText.startsWith(PLAIN_PREFIX)) {
    return cipherText.slice(PLAIN_PREFIX.length);
  }

  const key = getKey();
  if (!key) {
    return cipherText;
  }

  const parts = cipherText.split(":");
  if (parts.length !== 3) {
    // Not encrypted (legacy plaintext) — return as-is
    return cipherText;
  }

  const [ivHex, authTagHex, encryptedHex] = parts;

  try {
    const iv = Buffer.from(ivHex, "hex");
    const authTag = Buffer.from(authTagHex, "hex");
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedHex, "hex", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  } catch (err) {
    console.warn("[Vault] Decryption failed — returning raw value", err);
    return cipherText;
  }
}

/**
 * Check if AES encryption is properly configured.
 */
export function isEncryptionEnabled(): boolean {
  return !!getKey();
}
