import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type JsonWebKey,
  type KeyObject,
} from "node:crypto";
import { b64u, fromB64u, isHostname } from "./encoding.js";

/** A P-384 public key as a JWK, as the domain publishes it. */
export interface AppSignaturePublicJwk {
  kty: "EC";
  crv: "P-384";
  x: string;
  y: string;
  /**
   * The key's name in the domain's document. Not what App Signatures carry: their header `kid` is
   * always the key's RFC 7638 thumbprint ({@link jwkThumbprint}).
   */
  kid?: string;
  alg?: "ES384";
  use?: "sig";
}

/** A P-384 private key as a JWK. Keep it secret: in a secret manager, never in the frontend. */
export interface AppSignaturePrivateJwk extends AppSignaturePublicJwk {
  d: string;
}

/** A freshly generated key pair. */
export interface GeneratedAppSignatureKey {
  /** The key's id: the one given, else its RFC 7638 thumbprint. */
  kid: string;
  /** For the signing backend only. */
  privateJwk: AppSignaturePrivateJwk;
  /** For `/.well-known/wc-domain-verify.json`. */
  publicJwk: AppSignaturePublicJwk;
}

/** Where the domain publishes its document. */
export const WELL_KNOWN_PATH = "/.well-known/wc-domain-verify.json";

/** What every `allowed_organizations` entry starts with: the rest is the organization's. */
export const ORGANIZATION_ID_PREFIX = "wc_domain_verification_organization_";

/** The organization service's limits on the document. */
export const MAX_DOCUMENT_KEYS = 16;
export const MAX_DOCUMENT_ORGANIZATIONS = 32;
export const MAX_DOCUMENT_PROJECTS = 256;
const MAX_ID_LEN = 128;

/**
 * RFC 7638 thumbprint (SHA-256) of a P-384 JWK: the header `kid` of every App Signature it makes,
 * which wallets and the Relay require, and the document `kid` a key gets when it names none.
 */
export function jwkThumbprint(jwk: { crv: string; kty: string; x: string; y: string }): string {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return b64u(createHash("sha256").update(canonical, "utf8").digest());
}

/** Makes a P-384 key pair for App Signatures. `kid` defaults to the key's thumbprint. */
export function generateAppSignatureKey(options: { kid?: string } = {}): GeneratedAppSignatureKey {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
  const jwk = privateKey.export({ format: "jwk" }) as { x: string; y: string; d: string };
  const base = { kty: "EC" as const, crv: "P-384" as const, x: jwk.x, y: jwk.y };
  const kid = options.kid ?? jwkThumbprint(base);
  checkKid(kid);
  const publicJwk: AppSignaturePublicJwk = { ...base, kid, alg: "ES384", use: "sig" };
  return { kid, publicJwk, privateJwk: { ...publicJwk, d: jwk.d } };
}

function checkKid(kid: string) {
  if (!isId(kid)) throw new Error("kid must be 1-128 printable ASCII characters, no spaces");
}

const isId = (s: string) => s.length > 0 && s.length <= MAX_ID_LEN && /^[\x21-\x7e]+$/.test(s);

/**
 * A P-384 private key: a `KeyObject`, or a JWK with `d`. Throws for anything else, so a backend
 * misconfigured with another curve or a public key fails at start, not at its first signature.
 */
export function toPrivateKey(key: KeyObject | AppSignaturePrivateJwk | JsonWebKey): KeyObject {
  const object = isKeyObject(key)
    ? key
    : createPrivateKey({ key: key as JsonWebKey, format: "jwk" });
  if (object.type !== "private") throw new Error("the App Signature key must be a private key");
  assertP384(object);
  return object;
}

/** The public JWK of a P-384 key (private or public), with `kid` when given. */
export function publicJwkOf(
  key: KeyObject | AppSignaturePublicJwk | JsonWebKey,
  kid?: string,
): AppSignaturePublicJwk {
  const object = isKeyObject(key)
    ? key
    : createPublicKey({ key: stripPrivate(key as JsonWebKey), format: "jwk" });
  assertP384(object);
  const pub = object.type === "public" ? object : createPublicKey(object);
  const jwk = pub.export({ format: "jwk" }) as { x: string; y: string };
  const out: AppSignaturePublicJwk = { kty: "EC", crv: "P-384", x: jwk.x, y: jwk.y };
  const name = kid ?? (isKeyObject(key) ? undefined : (key as { kid?: string }).kid);
  if (name !== undefined) {
    checkKid(name);
    out.kid = name;
  }
  return out;
}

function stripPrivate(jwk: JsonWebKey): JsonWebKey {
  const { d: _d, ...rest } = jwk as JsonWebKey & { d?: string };
  return rest;
}

function isKeyObject(key: unknown): key is KeyObject {
  return (
    !!key &&
    typeof key === "object" &&
    typeof (key as KeyObject).export === "function" &&
    typeof (key as KeyObject).type === "string"
  );
}

function assertP384(key: KeyObject) {
  if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "secp384r1") {
    throw new Error("the App Signature key must be an EC P-384 key (ES384)");
  }
}

/** What the document allows. */
export interface WellKnownDocumentOptions {
  /**
   * The verification IDs of the organizations that may sign for the domain, each
   * `wc_domain_verification_organization_<id>`, from the Dashboard's domain verification page.
   */
  allowedOrganizations: string[];
  /** Optional: only these project IDs. */
  allowedProjects?: string[];
  /** The public keys. A private JWK is refused: it would publish the secret. */
  keys: (AppSignaturePublicJwk | KeyObject | JsonWebKey)[];
}

/**
 * The text of `/.well-known/wc-domain-verify.json`: `{ allowed_organizations, allowed_projects?,
 * keys }`, pretty-printed, with a final newline. Serve these exact bytes: the TXT record holds
 * their hash ({@link txtRecordValue}), so any re-formatting breaks it.
 */
export function wellKnownDocument(options: WellKnownDocumentOptions): string {
  const { allowedOrganizations, allowedProjects, keys } = options;
  if (allowedOrganizations.length === 0) throw new Error("allowedOrganizations is empty");
  if (allowedOrganizations.length > MAX_DOCUMENT_ORGANIZATIONS) {
    throw new Error(`at most ${MAX_DOCUMENT_ORGANIZATIONS} organizations`);
  }
  for (const id of allowedOrganizations) {
    const rest = id.startsWith(ORGANIZATION_ID_PREFIX)
      ? id.slice(ORGANIZATION_ID_PREFIX.length)
      : "";
    if (!/^[A-Za-z0-9_-]+$/.test(rest) || !isId(id)) {
      throw new Error(
        `"${id}" isn't an organization's verification ID (${ORGANIZATION_ID_PREFIX}…)`,
      );
    }
  }
  if (allowedProjects && allowedProjects.length > MAX_DOCUMENT_PROJECTS) {
    throw new Error(`at most ${MAX_DOCUMENT_PROJECTS} projects`);
  }
  for (const id of allowedProjects ?? []) {
    if (!isId(id)) throw new Error(`"${id}" isn't a project ID`);
  }
  if (keys.length > MAX_DOCUMENT_KEYS) throw new Error(`at most ${MAX_DOCUMENT_KEYS} keys`);
  const jwks: AppSignaturePublicJwk[] = [];
  for (const key of keys) {
    if (!isKeyObject(key) && typeof (key as { d?: unknown }).d !== "undefined") {
      throw new Error("a key carries its private part (`d`): publish public keys only");
    }
    if (isKeyObject(key) && key.type !== "public") {
      throw new Error("publish public keys only: pass the public KeyObject");
    }
    const jwk = publicJwkOf(key);
    const given: Partial<AppSignaturePublicJwk> = isKeyObject(key)
      ? {}
      : (key as AppSignaturePublicJwk);
    const full: AppSignaturePublicJwk = {
      ...jwk,
      ...(given.alg && { alg: given.alg }),
      ...(given.use && { use: given.use }),
    };
    if (jwks.some((k) => k.x === full.x && k.y === full.y)) continue;
    if (full.kid && jwks.some((k) => k.kid === full.kid)) {
      throw new Error(`kid "${full.kid}" names more than one key`);
    }
    jwks.push(full);
  }
  const doc = {
    allowed_organizations: [...new Set(allowedOrganizations)],
    ...(allowedProjects && { allowed_projects: [...new Set(allowedProjects)] }),
    keys: jwks,
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}

/**
 * The TXT record value for a document: `sha256=` and the unpadded base64url SHA-256 of its exact
 * bytes, as served.
 */
export function txtRecordValue(document: string | Uint8Array): string {
  return `sha256=${b64u(createHash("sha256").update(document).digest())}`;
}

/** Where the TXT record goes: `_wc_domain_verify.<domain>`. */
export function txtRecordName(domain: string): string {
  return `_wc_domain_verify.${checkedDomain(domain)}`;
}

/** Where the document goes: `https://<domain>/.well-known/wc-domain-verify.json`. */
export function wellKnownUrl(domain: string): string {
  return `https://${checkedDomain(domain)}${WELL_KNOWN_PATH}`;
}

function checkedDomain(domain: string): string {
  if (!isHostname(domain)) {
    throw new Error(`"${domain}" isn't a bare lowercase hostname (punycode for non-ASCII names)`);
  }
  return domain;
}

/** A JWK's coordinates are a point on P-384. Any other curve, P-256 included, is refused. */
export function isP384PublicJwk(jwk: unknown): jwk is AppSignaturePublicJwk {
  const k = jwk as Partial<AppSignaturePublicJwk> | undefined;
  if (k?.kty !== "EC" || k.crv !== "P-384" || typeof k.x !== "string" || typeof k.y !== "string") {
    return false;
  }
  if (fromB64u(k.x)?.length !== 48 || fromB64u(k.y)?.length !== 48) return false;
  try {
    createPublicKey({ key: { kty: "EC", crv: "P-384", x: k.x, y: k.y }, format: "jwk" });
    return true;
  } catch {
    return false;
  }
}
