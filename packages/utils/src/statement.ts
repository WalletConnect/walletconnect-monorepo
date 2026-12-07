import { sha256 } from "@noble/hashes/sha256";
import { p384 } from "@noble/curves/p384";
import { sha384 } from "@noble/hashes/sha512";
import { concat, fromString, toString } from "uint8arrays";

/**
 * Verify v4 identity statements: what WalletConnect vouches for about an app's domain, signed by
 * WalletConnect's organization service, so a wallet needn't trust the Relay for the app's identity.
 *
 * The Relay forwards the statement verbatim as `appMetadata.statement` next to the app's JWT: a
 * compact JWS, ES384, header `typ` {@link VERIFY_STATEMENT_TYP} and `kid`, with claims `domain`,
 * `projectId`, `keys` (RFC 7638 thumbprints of the keys the app's organization may sign with),
 * `jwks` (those keys), `tier`, `name`, `organizationName`, `icon`, `registrableDomain`, `iconHash`, `isScam`,
 * `isSimilarTo`, `blocked`, `requireSignatures`, `iat` and `exp` (`iat` + 10 minutes). The same
 * rules as the Sign v3 SDK's (yttrium `crates/sign-v3/src/protocol/statement.rs`).
 */
export const VERIFY_STATEMENT_TYP = "wc-verify-statement+jwt";

/** How long after its `exp` a statement is still accepted, in seconds. */
export const VERIFY_STATEMENT_CLOCK_SKEW_S = 60;

/** A P-384 public key as a JWK. Other members (`kid`, `alg`, `use`) are ignored. */
export interface VerifyStatementJwk {
  kty: string;
  crv: string;
  x: string;
  y: string;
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
  | "statement_project_mismatch"
  | "statement_domain_blocked"
  | "statement_app_key_mismatch";

/** A statement that checked out. */
export interface VerifiedStatement {
  domain: string;
  /**
   * `domain`'s registrable domain (eTLD+1), as WalletConnect computed it from the Public Suffix
   * List. Undefined when the statement has none.
   */
  registrableDomain?: string;
  projectId: string;
  tier: string;
  name?: string;
  organizationName?: string;
  icon?: string;
  isScam: boolean;
  isSimilarTo?: string;
  blocked: boolean;
  /** The app's keys, each listed by thumbprint in `keys`. */
  jwks: { kid?: string; publicKey: Uint8Array }[];
}

export interface VerifyStatementContext {
  keys: VerifyStatementKeys;
  /** Unix seconds. */
  nowS: number;
  /** The app's project, when the SDK knows it. */
  projectId?: string;
}

const b64u = (bytes: Uint8Array) => toString(bytes, "base64url");
const fromB64u = (s: string) => fromString(s.replace(/=+$/, ""), "base64url");

/** RFC 7638 thumbprint of an EC JWK. */
export function jwkThumbprint(jwk: { crv: string; kty: string; x: string; y: string }): string {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return b64u(sha256(fromString(canonical, "utf8")));
}

/** The uncompressed point of a P-384 JWK, or undefined (for P-256 and any other curve too). */
function publicKeyOf(jwk: unknown): Uint8Array | undefined {
  const k = jwk as Partial<VerifyStatementJwk> | undefined;
  if (k?.kty !== "EC" || k.crv !== "P-384" || typeof k.x !== "string" || typeof k.y !== "string") {
    return undefined;
  }
  try {
    const x = fromB64u(k.x);
    const y = fromB64u(k.y);
    if (x.length !== 48 || y.length !== 48) return undefined;
    const point = concat([new Uint8Array([0x04]), x, y]);
    p384.ProjectivePoint.fromHex(point).assertValidity();
    return point;
  } catch {
    return undefined;
  }
}

interface Jws {
  header: Record<string, unknown>;
  claims: Record<string, unknown>;
  signingInput: string;
  signature: Uint8Array;
}

/**
 * A compact ES384 JWS, undecoded signature checked for size only (96 bytes, r || s). Any other
 * `alg`, ES256 included, is rejected.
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
    if (header.alg !== "ES384" || signature.length !== 96) return undefined;
    return { header, claims, signingInput: `${parts[0]}.${parts[1]}`, signature };
  } catch {
    return undefined;
  }
}

function es384(jws: Jws, publicKey: Uint8Array): boolean {
  try {
    return p384.verify(jws.signature, sha384(fromString(jws.signingInput, "utf8")), publicKey, {
      lowS: false,
    });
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
  if (!es384(jws, trusted)) throw new Invalid("statement_bad_signature");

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
  const projectId = str("projectId");
  if (ctx.projectId && ctx.projectId.toLowerCase() !== projectId.toLowerCase()) {
    throw new Invalid("statement_project_mismatch");
  }
  if (!Array.isArray(c.keys) || !c.keys.every((k) => typeof k === "string")) {
    throw new Invalid("statement_malformed");
  }
  if (!Array.isArray(c.jwks)) throw new Invalid("statement_malformed");
  const thumbprints = c.keys as string[];
  const jwks: VerifiedStatement["jwks"] = [];
  for (const jwk of c.jwks as Record<string, unknown>[]) {
    if (
      !jwk ||
      typeof jwk !== "object" ||
      ["kty", "crv", "x", "y"].some((m) => typeof jwk[m] !== "string")
    ) {
      throw new Invalid("statement_malformed");
    }
    // Only a key whose thumbprint the statement lists.
    if (!thumbprints.includes(jwkThumbprint(jwk as unknown as VerifyStatementJwk))) continue;
    const publicKey = publicKeyOf(jwk);
    if (publicKey) {
      jwks.push({ ...(typeof jwk.kid === "string" && { kid: jwk.kid }), publicKey });
    }
  }
  return {
    domain,
    registrableDomain: opt("registrableDomain"),
    projectId,
    tier: str("tier"),
    name: opt("name"),
    organizationName: opt("organizationName"),
    icon: opt("icon"),
    isScam: flag("isScam"),
    isSimilarTo: opt("isSimilarTo"),
    blocked: flag("blocked"),
    jwks,
  };
}

/**
 * Is the app's JWT signed by one of the statement's keys (the one its `kid` names, if it names
 * one)?
 */
export function isSignedByStatementKey(jwt: string, statement: VerifiedStatement): boolean {
  const jws = splitJws(jwt);
  if (!jws) return false;
  const kid = typeof jws.header.kid === "string" ? jws.header.kid : undefined;
  return statement.jwks
    .filter((k) => !kid || !k.kid || k.kid === kid)
    .some((k) => es384(jws, k.publicKey));
}
