import {
  createPublicKey,
  verify as nodeVerify,
  type JsonWebKey,
  type KeyObject,
} from "node:crypto";
import { hashPlaintext, isHostname, originHost } from "./encoding.js";
import {
  type AppSignatureClaims,
  type Es256Signer,
  keySigner,
  MAX_LIFETIME_S,
  CLOCK_SKEW_S,
  signJwt,
} from "./jwt.js";
import {
  type AppSignaturePrivateJwk,
  type AppSignaturePublicJwk,
  isP256PublicJwk,
  publicJwkOf,
  toPrivateKey,
} from "./keys.js";
import {
  type MessageKind,
  type Policy,
  type SigningContext,
  SIGN_V2_CONNECT_METHODS,
  SIGN_V3_CONNECT_METHOD,
} from "./policy.js";

/** The longest `requestJson` signed by default, in bytes. */
export const DEFAULT_MAX_REQUEST_BYTES = 256 * 1024;
/** Default `exp`: this many seconds from now. */
export const DEFAULT_LIFETIME_S = 120;
/** Longest `lifetimeSeconds` allowed: the Relay's 10 minutes, less its clock skew. */
export const MAX_SIGNER_LIFETIME_S = MAX_LIFETIME_S - CLOCK_SKEW_S;

/** Why the backend refused to sign. */
export type AppSignatureRefusalCode =
  /** No signed-in user: the backend signs nothing for anonymous callers. */
  | "unauthenticated"
  /** `requestJson` isn't a JSON-RPC message, or `cnx` isn't a connection. */
  | "malformed_request"
  /** `requestJson` is larger than `maxRequestBytes`. */
  | "request_too_large"
  /** Asked to sign for a domain this signer doesn't sign for. */
  | "wrong_domain"
  /** The call to the backend came from another site's `Origin`. */
  | "origin_mismatch"
  /** A Sign v3 message without `cnx`, or a connection request whose `cnx` isn't a bindingPub. */
  | "connection_mismatch"
  /** An authenticate request for another domain. */
  | "domain_mismatch"
  /** The policy refused it. */
  | "policy_refused";

const STATUS: Record<AppSignatureRefusalCode, number> = {
  unauthenticated: 401,
  malformed_request: 400,
  request_too_large: 413,
  wrong_domain: 403,
  origin_mismatch: 403,
  connection_mismatch: 400,
  domain_mismatch: 403,
  policy_refused: 403,
};

/** The backend refused to sign. `status` is the HTTP status to answer the frontend with. */
export class AppSignatureRefusedError extends Error {
  public readonly name = "AppSignatureRefusedError";
  public readonly status: number;
  constructor(
    public readonly code: AppSignatureRefusalCode,
    public readonly reason: string,
  ) {
    super(`${code}: ${reason}`);
    this.status = STATUS[code];
  }
}

/** A key the signer holds itself, or a KMS behind a callback. */
export type AppSignatureKey =
  | KeyObject
  | AppSignaturePrivateJwk
  | JsonWebKey
  | {
      /** Signs with ES256; see {@link Es256Signer}. */
      sign: Es256Signer;
      /**
       * The key's public JWK. Recommended: each signature is checked against it before it's
       * returned, so a misconfigured KMS key fails here, not at the Relay.
       */
      publicJwk?: AppSignaturePublicJwk;
    };

export interface AppSignerOptions<User = unknown> {
  /**
   * The domain (or domains) this key is published for: bare lowercase hostnames, punycode for
   * non-ASCII names. The signer never signs for any other.
   */
  domain: string | string[];
  key: AppSignatureKey;
  /**
   * The `kid` to put in the header. Default: the JWK's `kid`, else none (the Relay then tries
   * every key of the domain). Set it to the `kid` the document publishes the key under.
   */
  kid?: string;
  /** Decides what gets signed. Required: there is no "sign anything" default. */
  policy: Policy<User>;
  /** Seconds until `exp`. Default {@link DEFAULT_LIFETIME_S}; at most {@link MAX_SIGNER_LIFETIME_S}. */
  lifetimeSeconds?: number;
  /** Default {@link DEFAULT_MAX_REQUEST_BYTES}. */
  maxRequestBytes?: number;
  /**
   * Refuse messages without `cnx` (Sign v2). Default `false`: the SDK signs its Sign v2 traffic
   * too, which carries no `cnx`.
   */
  requireConnection?: boolean;
  /** Unix seconds. For tests. */
  now?: () => number;
}

/** One call to the backend. */
export interface SignInput<User = unknown> {
  /** The SDK's `requestJson`, exactly as received. */
  requestJson: string;
  /** The SDK's `cnx`, when it passed one (Sign v3). */
  cnx?: string;
  /**
   * The signed-in user from the app's own session (cookie, bearer token…), checked by the app.
   * `undefined`, `null` or `false`: not signed in, and nothing is signed.
   */
  user: User | null | undefined | false;
  /**
   * The `Origin` header of the call to the backend, when it has one. A browser on another site
   * sends its own: refused unless it is the domain signed for.
   */
  origin?: string;
  /** Which of the signer's domains to sign for. Required when it has several. */
  domain?: string;
}

export interface SignResult {
  appSignature: string;
  claims: AppSignatureClaims;
}

export interface AppSigner<User = unknown> {
  /** The checks and the policy, then the signature. Throws {@link AppSignatureRefusedError}. */
  sign(input: SignInput<User>): Promise<SignResult>;
  /** The checks and the policy alone: the refusal, or undefined when it would sign. */
  check(input: SignInput<User>): Promise<AppSignatureRefusedError | undefined>;
  /** The domains it signs for. */
  readonly domains: readonly string[];
  /** The header `kid`, if any. */
  readonly kid?: string;
}

/**
 * A Sign v3 connectionId: the Relay's region digit followed by a decimal u64, so it can start with
 * `0` (e.g. `09178356979748733185`): 1 to 21 digits.
 */
const CONNECTION_ID = /^[0-9]{1,21}$/;
/** A bindingPub: base64url without padding, a 32- or 33-byte key. */
const BINDING_PUB = /^[A-Za-z0-9_-]{43,44}$/;

/**
 * An App Signature signer for one app backend: checks each request, runs `policy` on it, and
 * signs it as an ES256 JWT with `iss`, `sub`, `exp` and (Sign v3) `cnx`.
 */
export function createAppSigner<User = unknown>(options: AppSignerOptions<User>): AppSigner<User> {
  const domains = Array.isArray(options.domain) ? [...options.domain] : [options.domain];
  if (domains.length === 0) throw new Error("domain is empty");
  for (const d of domains) {
    if (!isHostname(d)) {
      throw new Error(`"${d}" isn't a bare lowercase hostname (punycode for non-ASCII names)`);
    }
  }
  if (typeof options.policy !== "function") throw new Error("a policy is required");
  const lifetime = options.lifetimeSeconds ?? DEFAULT_LIFETIME_S;
  if (!Number.isInteger(lifetime) || lifetime < 10 || lifetime > MAX_SIGNER_LIFETIME_S) {
    throw new Error(`lifetimeSeconds must be an integer from 10 to ${MAX_SIGNER_LIFETIME_S}`);
  }
  const maxBytes = options.maxRequestBytes ?? DEFAULT_MAX_REQUEST_BYTES;
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));

  let signer: Es256Signer;
  let publicJwk: AppSignaturePublicJwk | undefined;
  let kid = options.kid;
  const key = options.key as { sign?: unknown; publicJwk?: AppSignaturePublicJwk };
  if (key && typeof key.sign === "function" && typeof (key as KeyObject).export !== "function") {
    signer = key.sign as Es256Signer;
    if (key.publicJwk !== undefined) {
      if (!isP256PublicJwk(key.publicJwk)) throw new Error("publicJwk isn't a P-256 public JWK");
      publicJwk = key.publicJwk;
    }
    kid ??= key.publicJwk?.kid;
  } else {
    const privateKey = toPrivateKey(options.key as KeyObject | JsonWebKey);
    signer = keySigner(privateKey);
    publicJwk = publicJwkOf(privateKey);
    kid ??= (options.key as { kid?: string }).kid;
  }
  const verifyKey =
    publicJwk &&
    createPublicKey({
      key: { kty: "EC", crv: "P-256", x: publicJwk.x, y: publicJwk.y },
      format: "jwk",
    });

  const refuse = (code: AppSignatureRefusalCode, reason: string) =>
    new AppSignatureRefusedError(code, reason);

  async function prepare(
    input: SignInput<User>,
  ): Promise<AppSignatureRefusedError | { domain: string; cnx?: string }> {
    const { user, requestJson, cnx } = input;
    if (user === undefined || user === null || user === false) {
      return refuse("unauthenticated", "sign in first: nothing is signed without a session");
    }
    const domain = input.domain ?? (domains.length === 1 ? domains[0] : undefined);
    if (!domain) return refuse("wrong_domain", "say which domain to sign for");
    if (!domains.includes(domain)) {
      return refuse("wrong_domain", `this key isn't published for ${domain}`);
    }
    if (input.origin !== undefined && originHost(input.origin) !== domain) {
      return refuse("origin_mismatch", `called from ${input.origin}, not https://${domain}`);
    }
    if (typeof requestJson !== "string") return refuse("malformed_request", "requestJson");
    if (Buffer.byteLength(requestJson, "utf8") > maxBytes) {
      return refuse("request_too_large", `requestJson is larger than ${maxBytes} bytes`);
    }
    if (cnx !== undefined && (typeof cnx !== "string" || cnx === "")) {
      return refuse("malformed_request", "cnx must be a non-empty string");
    }
    let message: unknown;
    try {
      message = JSON.parse(requestJson);
    } catch {
      return refuse("malformed_request", "requestJson is not JSON");
    }
    if (!message || typeof message !== "object" || Array.isArray(message)) {
      return refuse("malformed_request", "requestJson is not a JSON-RPC message");
    }
    const m = message as Record<string, any>;
    const method = typeof m.method === "string" ? m.method : undefined;
    const isResponse =
      method === undefined && m.id !== undefined && ("result" in m || "error" in m);
    if (method === undefined && !isResponse) {
      return refuse("malformed_request", "requestJson is not a JSON-RPC message");
    }

    let kind: MessageKind;
    if (isResponse) kind = "response";
    else if (method === SIGN_V3_CONNECT_METHOD) kind = "connect";
    else if ((SIGN_V2_CONNECT_METHODS as readonly string[]).includes(method!)) kind = "connect";
    else if (method === "wc_sessionRequest") kind = "request";
    else kind = "session";

    // cnx: the proposal's bindingPub, or a message's connectionId.
    if (cnx !== undefined) {
      const ok =
        method === SIGN_V3_CONNECT_METHOD ? BINDING_PUB.test(cnx) : CONNECTION_ID.test(cnx);
      if (!ok) {
        return refuse(
          "connection_mismatch",
          method === SIGN_V3_CONNECT_METHOD
            ? "a connection request's cnx is its bindingPub (base64url)"
            : "a message's cnx is its connectionId (decimal)",
        );
      }
    } else if (method === SIGN_V3_CONNECT_METHOD) {
      return refuse("connection_mismatch", "a Sign v3 connection request needs its cnx");
    } else if (options.requireConnection) {
      return refuse("connection_mismatch", "this backend signs Sign v3 messages only (cnx)");
    }

    // An authenticate request names the domain the user signs in to: only this one.
    if (method === "wc_sessionAuthenticate") {
      const authDomain = m.params?.authPayload?.domain;
      if (typeof authDomain !== "string" || originHost(authDomain) !== domain) {
        return refuse("domain_mismatch", `the authenticate request isn't for ${domain}`);
      }
    }

    const request = kind === "request" ? m.params?.request : undefined;
    const ctx: SigningContext<User> = {
      kind,
      method,
      message: m,
      ...(request && typeof request.method === "string" && { walletMethod: request.method }),
      ...(request && { walletParams: request.params }),
      ...(kind === "request" &&
        typeof m.params?.chainId === "string" && {
          chainId: m.params.chainId,
        }),
      ...(cnx !== undefined && { cnx }),
      protocol: cnx !== undefined ? "v3" : "v2",
      domain,
      user: user as User,
    };
    let decision: unknown;
    try {
      decision = await options.policy(ctx);
    } catch (e) {
      return refuse("policy_refused", `the policy failed: ${(e as Error)?.message ?? String(e)}`);
    }
    if (decision !== true) {
      return refuse(
        "policy_refused",
        typeof decision === "string" && decision ? decision : "the policy refused it",
      );
    }
    return { domain, ...(cnx !== undefined && { cnx }) };
  }

  return {
    domains,
    ...(kid !== undefined && { kid }),
    async check(input) {
      const prepared = await prepare(input);
      return prepared instanceof AppSignatureRefusedError ? prepared : undefined;
    },
    async sign(input) {
      const prepared = await prepare(input);
      if (prepared instanceof AppSignatureRefusedError) throw prepared;
      const claims: AppSignatureClaims = {
        iss: prepared.domain,
        sub: hashPlaintext(input.requestJson),
        exp: now() + lifetime,
        ...(prepared.cnx !== undefined && { cnx: prepared.cnx }),
      };
      const appSignature = await signJwt(claims, signer, kid);
      if (verifyKey) {
        const [h, c, s] = appSignature.split(".");
        const ok = nodeVerify(
          "sha256",
          Buffer.from(`${h}.${c}`, "ascii"),
          { key: verifyKey, dsaEncoding: "ieee-p1363" },
          Buffer.from(s, "base64url"),
        );
        if (!ok) throw new Error("the key signed with doesn't match its publicJwk");
      }
      return { appSignature, claims };
    },
  };
}

/** What an HTTP handler answers. */
export interface SignResponse {
  status: number;
  body: { appSignature: string } | { error: AppSignatureRefusalCode; reason: string };
}

/**
 * For an HTTP endpoint the SDK's callback calls: reads `{ requestJson, cnx? }` from the parsed JSON
 * body, signs, and returns the status and body to answer with. `user` and `origin` come from the
 * app's own request handling (its session, and the `Origin` header).
 */
export async function handleSignRequest<User>(
  signer: AppSigner<User>,
  body: unknown,
  context: { user: SignInput<User>["user"]; origin?: string; domain?: string },
): Promise<SignResponse> {
  const b = (body ?? {}) as { requestJson?: unknown; cnx?: unknown };
  try {
    if (typeof b.requestJson !== "string") {
      throw new AppSignatureRefusedError("malformed_request", "requestJson must be a string");
    }
    if (b.cnx !== undefined && b.cnx !== null && typeof b.cnx !== "string") {
      throw new AppSignatureRefusedError("malformed_request", "cnx must be a string");
    }
    const { appSignature } = await signer.sign({
      requestJson: b.requestJson,
      ...(typeof b.cnx === "string" && { cnx: b.cnx }),
      user: context.user,
      ...(context.origin !== undefined && { origin: context.origin }),
      ...(context.domain !== undefined && { domain: context.domain }),
    });
    return { status: 200, body: { appSignature } };
  } catch (e) {
    if (e instanceof AppSignatureRefusedError) {
      return { status: e.status, body: { error: e.code, reason: e.reason } };
    }
    throw e;
  }
}
