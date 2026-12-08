import {
  createPublicKey,
  sign as nodeSign,
  verify as nodeVerify,
  type KeyObject,
} from "node:crypto";
import { b64u, fromB64u, hashPlaintext, isHostname, originHost } from "./encoding.js";
import { type AppSignaturePublicJwk, isP384PublicJwk, jwkThumbprint } from "./keys.js";

/** The Relay accepts `exp` at most this far ahead, in seconds. */
export const MAX_LIFETIME_S = 10 * 60;
/** The Relay still accepts a signature this long after its `exp`, in seconds. */
export const CLOCK_SKEW_S = 60;
/** The longest `appSignature` the Relay accepts, in bytes. */
export const MAX_JWT_LENGTH = 4096;

/** The App Signature JWS `alg`: ECDSA on P-384 with SHA-384. ES256 is refused. */
export const ALG = "ES384";

/** An App Signature's claims. */
export interface AppSignatureClaims {
  /** The domain the app signs for: a bare lowercase hostname. */
  iss: string;
  /** base64url SHA-256 of the plaintext JSON-RPC bytes (`requestJson`). */
  sub: string;
  /** Unix seconds. */
  exp: number;
  /** Sign v3: the connection (a decimal connectionId, which can start with 0, or the proposal's base64url bindingPub). */
  cnx?: string;
}

/**
 * Signs `signingInput` (the ASCII `<header>.<claims>`) with ES384 (ECDSA P-384, SHA-384). Returns
 * the signature as raw `r ‖ s` (96 bytes), or DER, which is converted. A KMS (AWS KMS
 * `ECDSA_SHA_384` on an `ECC_NIST_P384` key, Google Cloud KMS `EC_SIGN_P384_SHA384`, Azure Key Vault
 * `ES384`) signs here: hash `signingInput` with SHA-384 if the KMS wants a digest.
 */
export type Es384Signer = (signingInput: Uint8Array) => Promise<Uint8Array> | Uint8Array;

/** A raw `r ‖ s` ES384 signature (96 bytes) from a DER `ECDSA-Sig-Value`. */
export function derToJose(der: Uint8Array): Uint8Array {
  const buf = Buffer.from(der);
  const fail = () => {
    throw new Error("not a DER ECDSA signature");
  };
  let i = 0;
  if (buf[i++] !== 0x30) fail();
  let len = buf[i++];
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n !== 1) fail();
    len = buf[i++];
  }
  if (len !== buf.length - i) fail();
  const out = Buffer.alloc(96);
  for (const offset of [0, 48]) {
    if (buf[i++] !== 0x02) fail();
    const n = buf[i++];
    let int = buf.subarray(i, i + n);
    i += n;
    if (int.length !== n) fail();
    while (int.length > 48 && int[0] === 0) int = int.subarray(1);
    if (int.length > 48) fail();
    int.copy(out, offset + 48 - int.length);
  }
  if (i !== buf.length) fail();
  return out;
}

/** A 96-byte `r ‖ s`, from either encoding. */
export function joseSignature(signature: Uint8Array): Uint8Array {
  if (signature.length === 96) return signature;
  return derToJose(signature);
}

/** ES384 with a local private key, as `r ‖ s`. */
export const keySigner =
  (key: KeyObject): Es384Signer =>
  (input) =>
    nodeSign("sha384", input, { key, dsaEncoding: "ieee-p1363" });

/**
 * Encodes and signs a compact JWS: `{ alg: "ES384", typ: "JWT", kid }` over `claims`. `kid` must be
 * the signing key's RFC 7638 thumbprint ({@link jwkThumbprint}): wallets and the Relay refuse any
 * other.
 */
export async function signJwt(
  claims: AppSignatureClaims,
  signer: Es384Signer,
  kid: string,
): Promise<string> {
  const header = { alg: ALG, typ: "JWT", kid };
  const input = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(claims))}`;
  const signature = joseSignature(await signer(Buffer.from(input, "ascii")));
  const jwt = `${input}.${b64u(signature)}`;
  if (jwt.length > MAX_JWT_LENGTH) throw new Error("the App Signature is longer than 4 KiB");
  return jwt;
}

/** Why the Relay refuses an App Signature: the `reason` of its `403 invalid_app_signature`. */
export type InvalidAppSignatureReason =
  | "malformed"
  | "unsupported_alg"
  | "invalid_iss"
  | "expired"
  | "exp_too_far"
  | "origin_mismatch"
  | "sub_mismatch"
  | "connection_mismatch"
  | "domain_not_in_organization"
  | "missing_kid"
  | "unknown_key"
  | "key_not_yet_valid"
  | "bad_signature";

/** A published key, with when it passed its 24 h hold (unix seconds), when known. */
export interface VerificationKey {
  jwk: AppSignaturePublicJwk;
  /**
   * The key's name in the domain's document; defaults to the JWK's `kid`. Not what the header's
   * `kid` must name: that is the key's RFC 7638 thumbprint.
   */
  kid?: string;
  /** Unix seconds; the Relay ignores a key before it. Default: valid now. */
  validFrom?: number;
}

export interface VerifyAppSignatureOptions {
  /** The domains the app's organization may sign for, each with its keys. */
  domains: Record<string, (VerificationKey | AppSignaturePublicJwk)[]>;
  /** The plaintext the JWT is for; checked against `sub` when given. */
  requestJson?: string;
  /** The connection the request is for; checked against `cnx` when given. */
  cnx?: string;
  /** The request's `Origin` header, when it has one (browsers). */
  origin?: string;
  /** Unix seconds. Default: now. */
  nowS?: number;
}

export type VerifyAppSignatureResult =
  | { valid: true; claims: AppSignatureClaims; kid: string }
  | { valid: false; reason: InvalidAppSignatureReason };

/**
 * Checks an App Signature the way the Relay does, with the same reasons: for tests, and to find out
 * why the Relay refuses one. It doesn't replace the Relay's check, which also asks WalletConnect
 * for the domain's keys, blocks and `requireSignatures`.
 */
export function verifyAppSignature(
  jwt: string,
  options: VerifyAppSignatureOptions,
): VerifyAppSignatureResult {
  const fail = (reason: InvalidAppSignatureReason) => ({ valid: false as const, reason });
  const now = options.nowS ?? Math.floor(Date.now() / 1000);
  if (jwt.length > MAX_JWT_LENGTH) return fail("malformed");
  const parts = jwt.split(".");
  if (parts.length !== 3) return fail("malformed");
  const json = (part: string) => {
    const bytes = fromB64u(part);
    if (!bytes) return undefined;
    try {
      return JSON.parse(bytes.toString("utf8"));
    } catch {
      return undefined;
    }
  };
  const header = json(parts[0]);
  if (!header || typeof header !== "object" || typeof header.alg !== "string") {
    return fail("malformed");
  }
  // ES384 only: ES256 and every other `alg` are refused.
  if (header.alg !== ALG) return fail("unsupported_alg");
  if (header.kid !== undefined && typeof header.kid !== "string") return fail("malformed");
  const claims = json(parts[1]);
  if (
    !claims ||
    typeof claims !== "object" ||
    typeof claims.iss !== "string" ||
    typeof claims.sub !== "string" ||
    !Number.isInteger(claims.exp) ||
    (claims.cnx !== undefined && claims.cnx !== null && typeof claims.cnx !== "string")
  ) {
    return fail("malformed");
  }
  const signature = fromB64u(parts[2]);
  if (!signature || signature.length !== 96) return fail("malformed");

  if (!isHostname(claims.iss)) return fail("invalid_iss");
  if (claims.exp + CLOCK_SKEW_S <= now) return fail("expired");
  if (claims.exp > now + MAX_LIFETIME_S) return fail("exp_too_far");
  if (options.origin !== undefined && originHost(options.origin) !== claims.iss) {
    return fail("origin_mismatch");
  }
  if (options.requestJson !== undefined && claims.sub !== hashPlaintext(options.requestJson)) {
    return fail("sub_mismatch");
  }
  if (options.cnx !== undefined && claims.cnx !== options.cnx) return fail("connection_mismatch");

  const domainKeys = Object.prototype.hasOwnProperty.call(options.domains, claims.iss)
    ? options.domains[claims.iss]
    : undefined;
  if (!domainKeys) return fail("domain_not_in_organization");
  // Only the key whose thumbprint is `kid`: no `kid`, or one naming no key by thumbprint (the
  // key's own name in the document included), is refused, and no other key is tried.
  if (header.kid === undefined) return fail("missing_kid");
  const keys = domainKeys
    .map((k): VerificationKey => ("jwk" in k ? k : { jwk: k }))
    .filter((k) => isP384PublicJwk(k.jwk) && jwkThumbprint(k.jwk) === header.kid);
  if (keys.length === 0) return fail("unknown_key");
  const active = keys.filter((k) => (k.validFrom ?? -Infinity) <= now);
  if (active.length === 0) return fail("key_not_yet_valid");
  const input = Buffer.from(`${parts[0]}.${parts[1]}`, "ascii");
  const by = active.find((k) => {
    // P-384 only, and a key whose `alg` is anything but ES384 verifies nothing.
    if (!isP384PublicJwk(k.jwk) || (k.jwk.alg !== undefined && k.jwk.alg !== ALG)) return false;
    const { kty, crv, x, y } = k.jwk;
    const key = createPublicKey({ key: { kty, crv, x, y }, format: "jwk" });
    return nodeVerify("sha384", input, { key, dsaEncoding: "ieee-p1363" }, signature);
  });
  if (!by) return fail("bad_signature");
  const out: AppSignatureClaims = { iss: claims.iss, sub: claims.sub, exp: claims.exp };
  if (typeof claims.cnx === "string") out.cnx = claims.cnx;
  return { valid: true, claims: out, kid: header.kid };
}
