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
   * The key's name. App Signatures' header `kid` is always the key's RFC 7638 thumbprint
   * ({@link jwkThumbprint}), and so is the fragment of its verification method in did.json.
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
  /** The key's RFC 7638 thumbprint. */
  kid: string;
  /** For the signing backend only. */
  privateJwk: AppSignaturePrivateJwk;
  /** For the domain's did.json ({@link didDocument}). */
  publicJwk: AppSignaturePublicJwk;
}

/** Where the domain publishes its did:web DID document. */
export const DID_JSON_PATH = "/.well-known/did.json";

/** The DNS label of the TXT record that vouches for the document: `_did.<domain>`. */
export const TXT_LABEL = "_did";

/** The did.json service that carries the allowed organizations and projects. */
export const SERVICE_TYPE = "WalletConnectVerify";

/** What every `allowed_organizations` entry starts with: the rest is the organization's. */
export const ORGANIZATION_ID_PREFIX = "wc_domain_verification_organization_";

/** The organization service's limits on the document. */
export const MAX_DOCUMENT_KEYS = 16;
export const MAX_DOCUMENT_ORGANIZATIONS = 32;
export const MAX_DOCUMENT_PROJECTS = 256;
const MAX_ID_LEN = 128;

/**
 * RFC 7638 thumbprint (SHA-256) of a P-384 JWK: the header `kid` of every App Signature it makes,
 * which wallets and the Relay require, and the fragment of its verification method in did.json.
 */
export function jwkThumbprint(jwk: { crv: string; kty: string; x: string; y: string }): string {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return b64u(createHash("sha256").update(canonical, "utf8").digest());
}

/** Makes a P-384 key pair for App Signatures, named (`kid`) by its thumbprint. */
export function generateAppSignatureKey(): GeneratedAppSignatureKey {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
  const jwk = privateKey.export({ format: "jwk" }) as { x: string; y: string; d: string };
  const base = { kty: "EC" as const, crv: "P-384" as const, x: jwk.x, y: jwk.y };
  const kid = jwkThumbprint(base);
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

/** What the domain's did.json allows. */
export interface DidDocumentOptions {
  /** The domain the document is for: a bare lowercase hostname (punycode for non-ASCII names). */
  domain: string;
  /**
   * The verification IDs of the organizations that may sign for the domain, each
   * `wc_domain_verification_organization_<id>`, from the Dashboard's domain verification page.
   */
  allowedOrganizations: string[];
  /** Optional: only these projects, by their verification IDs from the Dashboard. */
  allowedProjects?: string[];
  /** The public keys. A private JWK is refused: it would publish the secret. */
  keys: (AppSignaturePublicJwk | KeyObject | JsonWebKey)[];
}

/** A did:web DID document, as {@link didDocument} writes it. */
export interface DidDocument {
  "@context": string[];
  id: string;
  alsoKnownAs?: string[];
  verificationMethod: {
    id: string;
    type: "JsonWebKey";
    controller: string;
    publicKeyJwk: AppSignaturePublicJwk;
  }[];
  assertionMethod: string[];
  service: {
    id: string;
    type: typeof SERVICE_TYPE;
    serviceEndpoint: { allowed_organizations: string[]; allowed_projects?: string[] };
  }[];
}

/**
 * The text of `/.well-known/did.json`: the domain's did:web DID document, pretty-printed, with a
 * final newline. Each key is a `JsonWebKey` verification method whose fragment is its RFC 7638
 * thumbprint, listed in `assertionMethod`; the organizations and projects are the
 * `WalletConnectVerify` service's `serviceEndpoint`. The TXT record holds the hash of its JCS form
 * ({@link txtRecordValue}), so re-formatting the file doesn't change it, but any change to its
 * content needs a new TXT record.
 */
export function didDocument(options: DidDocumentOptions): string {
  const { allowedOrganizations, allowedProjects, keys } = options;
  const did = didWeb(options.domain);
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
    if (!isId(id)) throw new Error(`"${id}" isn't a project's verification ID`);
  }
  const methods: DidDocument["verificationMethod"] = [];
  for (const key of keys) {
    if (!isKeyObject(key) && typeof (key as { d?: unknown }).d !== "undefined") {
      throw new Error("a key carries its private part (`d`): publish public keys only");
    }
    if (isKeyObject(key) && key.type !== "public") {
      throw new Error("publish public keys only: pass the public KeyObject");
    }
    // The JWK's own `kid`, if any, isn't published: the method's fragment names the key.
    const { kty, crv, x, y } = publicJwkOf(
      isKeyObject(key) ? key : { ...(key as JsonWebKey), kid: undefined },
    );
    const id = `${did}#${jwkThumbprint({ kty, crv, x, y })}`;
    if (methods.some((m) => m.id === id)) continue;
    methods.push({
      id,
      type: "JsonWebKey",
      controller: did,
      publicKeyJwk: { kty, crv, x, y, alg: "ES384", use: "sig" },
    });
  }
  if (methods.length > MAX_DOCUMENT_KEYS) throw new Error(`at most ${MAX_DOCUMENT_KEYS} keys`);
  const doc: DidDocument = {
    "@context": ["https://www.w3.org/ns/did/v1"],
    id: did,
    verificationMethod: methods,
    assertionMethod: methods.map((m) => m.id),
    service: [
      {
        id: `${did}#walletconnect`,
        type: SERVICE_TYPE,
        serviceEndpoint: {
          allowed_organizations: [...new Set(allowedOrganizations)],
          ...(allowedProjects && { allowed_projects: [...new Set(allowedProjects)] }),
        },
      },
    ],
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}

/** The did:web DID of a domain: `did:web:<domain>`. */
export function didWeb(domain: string): string {
  return `did:web:${checkedDomain(domain)}`;
}

/**
 * RFC 8785 JSON Canonicalization Scheme: what the TXT record's `h` hashes, so formatting and key
 * order don't matter.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw new Error("JCS has no form for NaN or Infinity");
    }
    const text = JSON.stringify(value);
    if (text === undefined) throw new Error(`JCS has no form for ${typeof value}`);
    return text;
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.keys(value)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`);
  return `{${entries.join(",")}}`;
}

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Multibase base58btc (`z`…). */
export function base58btc(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = "";
  while (n > 0n) {
    out = BASE58[Number(n % 58n)] + out;
    n /= 58n;
  }
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  return `z${"1".repeat(zeros)}${out}`;
}

/** A parsed did.json, or its text (or bytes) as served. */
export type DidDocumentInput = string | Uint8Array | Record<string, unknown>;

function parseDocument(document: DidDocumentInput): Record<string, unknown> {
  const value =
    typeof document === "string" || document instanceof Uint8Array
      ? JSON.parse(Buffer.from(document).toString("utf8"))
      : document;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("a DID document is a JSON object");
  }
  return value as Record<string, unknown>;
}

/**
 * The TXT record's `h`: multibase base58btc of the sha2-256 multihash (`0x12 0x20` and the digest)
 * of the document's JCS form.
 */
export function didDocumentHash(document: DidDocumentInput): string {
  const digest = createHash("sha256")
    .update(canonicalJson(parseDocument(document)), "utf8")
    .digest();
  return base58btc(Buffer.concat([Buffer.from([0x12, 0x20]), digest]));
}

/**
 * The `_did.<domain>` TXT record value for a did.json: `v=did1; did=<DID>; h=<hash>`. The DID is
 * the document's `id` (`did:web:<domain>`), or `did`: a did:webvh DID the document lists in
 * `alsoKnownAs`, when the domain also publishes that DID's log at `/.well-known/did.jsonl`.
 */
export function txtRecordValue(document: DidDocumentInput, options: { did?: string } = {}): string {
  const doc = parseDocument(document);
  const id = doc.id;
  if (typeof id !== "string" || !id.startsWith("did:web:")) {
    throw new Error("the document's id isn't a did:web DID");
  }
  const domain = id.slice("did:web:".length);
  checkedDomain(domain);
  const did = options.did ?? id;
  if (did !== id) {
    const aka = Array.isArray(doc.alsoKnownAs) ? doc.alsoKnownAs : [];
    if (
      !/^did:webvh:[^:]+:/.test(did) ||
      !did.endsWith(`:${domain}`) ||
      did.split(":").length !== 4
    ) {
      throw new Error(`"${did}" isn't did:webvh:<SCID>:${domain}`);
    }
    if (!aka.includes(did)) throw new Error(`the document's alsoKnownAs doesn't list ${did}`);
  }
  return `v=did1; did=${did}; h=${didDocumentHash(doc)}`;
}

/** Where the TXT record goes: `_did.<domain>`. */
export function txtRecordName(domain: string): string {
  return `${TXT_LABEL}.${checkedDomain(domain)}`;
}

/** Where the document goes: `https://<domain>/.well-known/did.json`. */
export function didJsonUrl(domain: string): string {
  return `https://${checkedDomain(domain)}${DID_JSON_PATH}`;
}

/**
 * The App Signature keys a did.json publishes: the verification methods its `assertionMethod`
 * references (or embeds), each as its public JWK with `kid` set to the method's fragment.
 * Verification methods it doesn't reference aren't App Signature keys.
 */
export function didDocumentKeys(document: DidDocumentInput): AppSignaturePublicJwk[] {
  const doc = parseDocument(document);
  const did = doc.id;
  if (typeof did !== "string") throw new Error("the document has no id");
  const methods = Array.isArray(doc.verificationMethod) ? doc.verificationMethod : [];
  const absolute = (ref: string) => (ref.startsWith("#") ? `${did}${ref}` : ref);
  const assertion = Array.isArray(doc.assertionMethod) ? doc.assertionMethod : [];
  return assertion.map((entry: unknown) => {
    const method =
      typeof entry === "string"
        ? methods.find(
            (m: any) => m && typeof m.id === "string" && absolute(m.id) === absolute(entry),
          )
        : entry;
    if (!method || typeof method !== "object") {
      throw new Error(`assertionMethod ${JSON.stringify(entry)} names no verification method`);
    }
    const { id, publicKeyJwk } = method as { id?: unknown; publicKeyJwk?: unknown };
    if (typeof id !== "string" || !absolute(id).startsWith(`${did}#`)) {
      throw new Error(`verification method ${JSON.stringify(id)} isn't ${did}#<fragment>`);
    }
    return { ...(publicKeyJwk as AppSignaturePublicJwk), kid: absolute(id).slice(did.length + 1) };
  });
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
