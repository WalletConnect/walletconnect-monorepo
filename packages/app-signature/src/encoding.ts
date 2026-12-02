import { createHash } from "node:crypto";

/** base64url without padding, as JWS and the TXT record use it. */
export const b64u = (bytes: Uint8Array | string): string =>
  Buffer.from(typeof bytes === "string" ? Buffer.from(bytes, "utf8") : bytes).toString("base64url");

/** Decodes base64url, padded or not. Undefined when it isn't base64url. */
export function fromB64u(text: string): Buffer | undefined {
  const unpadded = text.replace(/=+$/, "");
  if (!/^[A-Za-z0-9_-]*$/.test(unpadded)) return undefined;
  return Buffer.from(unpadded, "base64url");
}

/**
 * Verify v4 `sub`: base64url (no padding) SHA-256 of the plaintext's UTF-8 bytes. The same as
 * `hashPlaintext` in `@walletconnect/utils`, which wallets use to check it.
 */
export const hashPlaintext = (plaintext: string | Uint8Array): string =>
  b64u(createHash("sha256").update(plaintext).digest());

/**
 * A bare lowercase hostname, as the Relay wants `iss`: no scheme, port, path or trailing dot,
 * ASCII only (an internationalised name in its punycode form).
 */
export function isHostname(s: string): boolean {
  return (
    s.length > 0 &&
    s.length <= 253 &&
    s
      .split(".")
      .every(
        (label) =>
          label.length > 0 &&
          label.length <= 63 &&
          !label.startsWith("-") &&
          !label.endsWith("-") &&
          /^[a-z0-9-]+$/.test(label),
      )
  );
}

/**
 * The bare lowercase host of an `Origin` header value (or a bare host), without port. Undefined
 * for `null` or anything unparsable.
 */
export function originHost(origin: string): string | undefined {
  if (!origin || origin === "null") return undefined;
  for (const candidate of [origin, `https://${origin}`]) {
    try {
      const host = new URL(candidate).hostname;
      if (host) return host.toLowerCase().replace(/^\[|\]$/g, "");
    } catch {
      // not a URL: try it as a bare host
    }
  }
  return undefined;
}
