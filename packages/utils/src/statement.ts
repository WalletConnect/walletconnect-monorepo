import { sha256 } from "@noble/hashes/sha256";
import { p384 } from "@noble/curves/p384";
import { sha384 } from "@noble/hashes/sha512";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa";
import { concat, fromString, toString } from "uint8arrays";

/**
 * Verify v4 identity statements: what WalletConnect vouches for about an app's domain, signed by
 * WalletConnect's organization service, so a wallet needn't trust the Relay for the app's identity.
 *
 * The Relay forwards the statement verbatim as `appMetadata.statement` next to the app's JWT: a
 * compact JWS, ES384 or ML-DSA-44 ({@link VERIFY_ALGS}), header `typ` {@link VERIFY_STATEMENT_TYP} and `kid`, with claims `domain`,
 * `jwks` (the keys the app's organization may sign with, each with `kid` its RFC 7638 thumbprint;
 * a statement whose key's `kid` isn't its thumbprint is rejected), `isVerified` (Business verified), `name`, `organizationName`, `icon`, `registrableDomain`,
 * `iconHash`, `isScam`, `isSimilarTo`, `requireSignatures`, `iat` and `exp` (`iat` + 10 minutes).
 * WalletConnect signs no statement for a blocked domain. The same
 * rules as the Sign v3 SDK's (yttrium `crates/sign-v3/src/protocol/statement.rs`).
 */
export const VERIFY_STATEMENT_TYP = "wc-verify-statement+jwt";

/** How long after its `exp` a statement is still accepted, in seconds. */
export const VERIFY_STATEMENT_CLOCK_SKEW_S = 60;

/**
 * The JWS `alg`s Verify v4 accepts, for the statement and the app's JWT: ES384 (ECDSA P-384,
 * SHA-384, a 96-byte `r || s`) by an EC P-384 key, and ML-DSA-44 (RFC 9964: FIPS 204 pure
 * ML-DSA-44, empty context, a 2420-byte signature) by an AKP key. Any other `alg`, ES256 included,
 * is rejected.
 */
export const VERIFY_ALGS = ["ES384", "ML-DSA-44"] as const;
export type VerifyAlg = (typeof VERIFY_ALGS)[number];

const SIGNATURE_LENGTH: Record<VerifyAlg, number> = { ES384: 96, "ML-DSA-44": 2420 };
const ML_DSA_44_PUBLIC_KEY_LENGTH = 1312;

/**
 * A public key as a JWK: EC P-384 (`crv`, `x`, `y`, and `alg` ES384 if any), or AKP ML-DSA-44
 * (`alg` ML-DSA-44, `pub`). In a statement's `jwks`, `kid` is the key's RFC 7638 thumbprint; other
 * members (`use`) are ignored.
 */
export interface VerifyStatementJwk {
  kty: string;
  crv?: string;
  x?: string;
  y?: string;
  alg?: string;
  pub?: string;
  [member: string]: unknown;
}

/** Trusted statement keys, by `kid`. */
export type VerifyStatementKeys = Record<string, VerifyStatementJwk>;

/**
 * WalletConnect's statement signing keys, by `kid`. Empty until WalletConnect's production signing
 * key exists: until then every statement is untrusted (the app shows as unverified) unless the
 * client's `verifyStatementKeys` option sets the list, as local development and tests do.
 */
export const BUILT_IN_VERIFY_STATEMENT_KEYS: VerifyStatementKeys = {};

/** Why a statement didn't establish the app's identity. */
export type VerifyStatementInvalidReason =
  | "statement_missing"
  | "statement_malformed"
  | "statement_unknown_key"
  | "statement_bad_signature"
  | "statement_expired"
  | "statement_domain_mismatch"
  | "statement_app_key_mismatch";

/** A statement that checked out. */
export interface VerifiedStatement {
  domain: string;
  /**
   * `domain`'s registrable domain (eTLD+1), as WalletConnect computed it from the Public Suffix
   * List. Undefined when the statement has none.
   */
  registrableDomain?: string;
  /** Business verified: WalletConnect reviewed the app's organization. */
  isVerified: boolean;
  name?: string;
  organizationName?: string;
  icon?: string;
  isScam: boolean;
  isSimilarTo?: string;
  /** The app's keys, each with `kid` its RFC 7638 thumbprint. */
  jwks: VerifyPublicKey[];
}

export interface VerifyStatementContext {
  keys: VerifyStatementKeys;
  /** Unix seconds. */
  nowS: number;
}

const b64u = (bytes: Uint8Array) => toString(bytes, "base64url");
const fromB64u = (s: string) => fromString(s.replace(/=+$/, ""), "base64url");

/** A public key a signature can be checked against, and the one `alg` it verifies. */
export interface VerifyPublicKey {
  kid?: string;
  alg: VerifyAlg;
  /** P-384: the uncompressed point. ML-DSA-44: the 1312-byte public key. */
  publicKey: Uint8Array;
}

/**
 * RFC 7638 thumbprint of a JWK: base64url SHA-256 of its required members in lexicographic order.
 * EC: `crv`, `kty`, `x`, `y`; AKP (RFC 9964): `alg`, `kty`, `pub`. Undefined for another `kty` or a
 * member that isn't a string.
 */
export function jwkThumbprint(jwk: VerifyStatementJwk): string | undefined {
  const str = (v: unknown) => typeof v === "string";
  let canonical: string;
  if (jwk.kty === "EC" && str(jwk.crv) && str(jwk.x) && str(jwk.y)) {
    canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  } else if (jwk.kty === "AKP" && str(jwk.alg) && str(jwk.pub)) {
    canonical = JSON.stringify({ alg: jwk.alg, kty: jwk.kty, pub: jwk.pub });
  } else {
    return undefined;
  }
  return b64u(sha256(fromString(canonical, "utf8")));
}

/**
 * The key a JWK names: EC P-384 (an `alg`, if any, ES384) or AKP ML-DSA-44. Undefined for anything
 * else, P-256 included.
 */
function publicKeyOf(jwk: unknown): Omit<VerifyPublicKey, "kid"> | undefined {
  const k = jwk as Partial<VerifyStatementJwk> | undefined;
  try {
    if (k?.kty === "EC") {
      if (k.crv !== "P-384" || (k.alg !== undefined && k.alg !== "ES384")) return undefined;
      if (typeof k.x !== "string" || typeof k.y !== "string") return undefined;
      const x = fromB64u(k.x);
      const y = fromB64u(k.y);
      if (x.length !== 48 || y.length !== 48) return undefined;
      const point = concat([new Uint8Array([0x04]), x, y]);
      p384.ProjectivePoint.fromHex(point).assertValidity();
      return { alg: "ES384", publicKey: point };
    }
    if (k?.kty === "AKP" && k.alg === "ML-DSA-44" && typeof k.pub === "string") {
      const publicKey = fromB64u(k.pub);
      if (publicKey.length !== ML_DSA_44_PUBLIC_KEY_LENGTH) return undefined;
      return { alg: "ML-DSA-44", publicKey };
    }
  } catch {
    // not base64url, or not a point on the curve
  }
  return undefined;
}

interface Jws {
  header: Record<string, unknown>;
  alg: VerifyAlg;
  claims: Record<string, unknown>;
  signingInput: string;
  signature: Uint8Array;
}

/**
 * A compact JWS whose `alg` is one of {@link VERIFY_ALGS}, its signature checked for size only.
 * Any other `alg`, ES256 included, is rejected.
 */
function splitJws(jws: string): Jws | undefined {
  const parts = jws.split(".");
  if (parts.length !== 3) return undefined;
  try {
    const header = JSON.parse(toString(fromB64u(parts[0]), "utf8"));
    const claims = JSON.parse(toString(fromB64u(parts[1]), "utf8"));
    const signature = fromB64u(parts[2]);
    if (!header || typeof header !== "object" || !claims || typeof claims !== "object") {
      return undefined;
    }
    const alg = VERIFY_ALGS.find((a) => a === header.alg);
    if (!alg || signature.length !== SIGNATURE_LENGTH[alg]) return undefined;
    return { header, alg, claims, signingInput: `${parts[0]}.${parts[1]}`, signature };
  } catch {
    return undefined;
  }
}

/** Is `jws` signed by `key`? A key of another algorithm than the JWS `alg` never verifies. */
function verifies(jws: Jws, key: Omit<VerifyPublicKey, "kid">): boolean {
  if (key.alg !== jws.alg) return false;
  const input = fromString(jws.signingInput, "utf8");
  try {
    if (key.alg === "ES384") {
      return p384.verify(jws.signature, sha384(input), key.publicKey, { lowS: false });
    }
    // FIPS 204 pure ML-DSA-44 with an empty context.
    return ml_dsa44.verify(key.publicKey, input, jws.signature);
  } catch {
    return false;
  }
}

class Invalid extends Error {
  constructor(public readonly reason: VerifyStatementInvalidReason) {
    super(reason);
  }
}

/**
 * Checks a statement for the app JWT's `iss`: signed by a trusted key, not expired (with
 * {@link VERIFY_STATEMENT_CLOCK_SKEW_S} of slack), for `iss`, and for the app's project when known.
 */
export function verifyStatement(
  jws: string,
  iss: string,
  ctx: VerifyStatementContext,
): { statement: VerifiedStatement } | { invalid: VerifyStatementInvalidReason } {
  try {
    return { statement: check(jws, iss, ctx) };
  } catch (e) {
    if (e instanceof Invalid) return { invalid: e.reason };
    return { invalid: "statement_malformed" };
  }
}

function check(jwsText: string, iss: string, ctx: VerifyStatementContext): VerifiedStatement {
  const jws = splitJws(jwsText);
  if (!jws || jws.header.typ !== VERIFY_STATEMENT_TYP || typeof jws.header.kid !== "string") {
    throw new Invalid("statement_malformed");
  }
  const trusted = Object.prototype.hasOwnProperty.call(ctx.keys, jws.header.kid)
    ? publicKeyOf(ctx.keys[jws.header.kid])
    : undefined;
  if (!trusted) throw new Invalid("statement_unknown_key");
  if (!verifies(jws, trusted)) throw new Invalid("statement_bad_signature");

  const c = jws.claims;
  const str = (k: string) => {
    if (typeof c[k] !== "string") throw new Invalid("statement_malformed");
    return c[k] as string;
  };
  const opt = (k: string) => {
    if (c[k] === undefined || c[k] === null) return undefined;
    if (typeof c[k] !== "string") throw new Invalid("statement_malformed");
    return c[k] as string;
  };
  const flag = (k: string) => {
    if (c[k] === undefined) return false;
    if (typeof c[k] !== "boolean") throw new Invalid("statement_malformed");
    return c[k] as boolean;
  };
  if (typeof c.exp !== "number") throw new Invalid("statement_malformed");
  if (c.exp + VERIFY_STATEMENT_CLOCK_SKEW_S <= ctx.nowS) throw new Invalid("statement_expired");
  const domain = str("domain");
  if (domain !== iss) throw new Invalid("statement_domain_mismatch");
  if (typeof c.isVerified !== "boolean") throw new Invalid("statement_malformed");
  if (!Array.isArray(c.jwks)) throw new Invalid("statement_malformed");
  const jwks: VerifiedStatement["jwks"] = [];
  for (const jwk of c.jwks as Record<string, unknown>[]) {
    if (!jwk || typeof jwk !== "object" || Array.isArray(jwk)) {
      throw new Invalid("statement_malformed");
    }
    // A key type with no thumbprint here is skipped (a later kind this SDK can't use).
    const thumbprint = jwkThumbprint(jwk as VerifyStatementJwk);
    if (!thumbprint) continue;
    // Its `kid` must be its thumbprint, recomputed: the statement is rejected otherwise.
    if (jwk.kid !== thumbprint) throw new Invalid("statement_malformed");
    const key = publicKeyOf(jwk);
    if (key) jwks.push({ kid: thumbprint, ...key });
  }
  return {
    domain,
    registrableDomain: opt("registrableDomain"),
    isVerified: c.isVerified as boolean,
    name: opt("name"),
    organizationName: opt("organizationName"),
    icon: opt("icon"),
    isScam: flag("isScam"),
    isSimilarTo: opt("isSimilarTo"),
    jwks,
  };
}

/**
 * Is the app's JWT signed by one of the statement's keys? When its `kid` is one of the keys'
 * thumbprints, only that key; otherwise (no `kid`, or the app's own `kid` naming none) any key of
 * the JWT's `alg`, as every listed key is equally the organization's.
 */
export function isSignedByStatementKey(jwt: string, statement: VerifiedStatement): boolean {
  const jws = splitJws(jwt);
  if (!jws) return false;
  const kid = typeof jws.header.kid === "string" ? jws.header.kid : undefined;
  const named = statement.jwks.filter((k) => kid !== undefined && k.kid === kid);
  return (named.length ? named : statement.jwks).some((k) => verifies(jws, k));
}
