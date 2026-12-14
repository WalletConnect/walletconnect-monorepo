import { safeJsonParse, safeJsonStringify } from "@walletconnect/safe-json";
import {
  BUILT_IN_VERIFY_STATEMENT_KEYS,
  decodeAppSignatureClaims,
  hashPlaintext,
  isSignedByStatementKey,
  verifyStatement,
} from "@walletconnect/utils";
import type {
  VerifiedStatement,
  VerifyStatementContext,
  VerifyStatementInvalidReason,
  VerifyStatementKeys,
} from "@walletconnect/utils";
import { VERIFY_SERVER } from "@walletconnect/core";
import type { ProposalTypes, SignClientTypes, Verify } from "@walletconnect/types";

/**
 * Who the app is, from WalletConnect's signed identity statement (Verify v4), once the SDK checked
 * it, the app's signature and that the signature is for this message: never from the app's own
 * metadata. Wallets see it as the app's metadata `name`, `url` and `icons` ({@link withIdentity}).
 */
export interface AppIdentity {
  /**
   * The domain the Relay verified the app's signature for, e.g. "app.uniswap.org". Always the
   * ASCII form (punycode for an internationalised name), never Unicode.
   */
  domain?: string;
  /** Only when WalletConnect reviewed the app. */
  name?: string;
  /**
   * The legal name of the app's organization, as WalletConnect reviewed it: only when the
   * organization is Business verified.
   */
  organizationName?: string;
  /** Only when WalletConnect reviewed the app; hosted by WalletConnect. */
  icon?: string;
  /** Flagged as a scam, by the identity statement or the Relay. Absent when not flagged. */
  isScam?: boolean;
  /**
   * The domain the app's domain looks confusingly like, e.g. "app.uniswap.org": the statement's,
   * else the Relay's. Absent when neither flagged one.
   */
  isSimilarTo?: string;
}

/**
 * The `verifyContext` wallets got before Verify v4, now filled from Verify v4 so existing wallet
 * code keeps working:
 * - `validation`: `VALID` when WalletConnect's statement established the app's domain, else
 *   `UNKNOWN`. Never `INVALID`: a message whose signature is for another message is dropped, never
 *   shown.
 * - `origin`: `https://` and that verified domain, else "".
 * - `isScam`: the statement's or the Relay's scam flag.
 * - `isSimilarTo`: the domain the app's looks like, the statement's, else the Relay's. Absent when
 *   neither flagged one.
 * - `organizationName`: the app's organization's reviewed legal name, from the statement only.
 *   Absent without one.
 * - `verifyUrl`: the app's own `metadata.verifyUrl` (deprecated), else the default Verify server, as
 *   before. Nothing is fetched from it.
 */
export function verifyContextOf(identity: AppIdentity, verifyUrl?: string): Verify.Context {
  const { domain } = identity;
  return {
    verified: {
      origin: domain ? `https://${domain}` : "",
      validation: domain ? "VALID" : "UNKNOWN",
      verifyUrl: verifyUrl || VERIFY_SERVER,
      isScam: identity.isScam === true,
      ...(identity.isSimilarTo && { isSimilarTo: identity.isSimilarTo }),
      ...(identity.organizationName && { organizationName: identity.organizationName }),
    },
  };
}

/** The JSON-RPC error a wallet answers a request with when its App Signature is for another. */
export const APP_SIGNATURE_MISMATCH = { code: -32600, message: "app_signature_mismatch" };

/** The JSON-RPC error a wallet answers an unsigned request with, on a session pinned to a domain. */
export const APP_SIGNATURE_REQUIRED = { code: -32600, message: "app_signature_required" };

/**
 * The JSON-RPC error a wallet answers a request signed by another domain than the one its session
 * is pinned to with.
 */
export const APP_SIGNATURE_DOMAIN_CHANGED = {
  code: -32600,
  message: "app_signature_domain_changed",
};

/**
 * The JSON-RPC error a client answers a relay-delivered request with when the envelope tag it came
 * under isn't its method's request tag.
 */
export const TAG_MISMATCH = { code: -32600, message: "tag_mismatch" };

/** The errors a wallet answers a request it dropped for its App Signature or tag with, as is. */
export const APP_SIGNATURE_ERRORS: readonly { code: number; message: string }[] = [
  APP_SIGNATURE_MISMATCH,
  APP_SIGNATURE_REQUIRED,
  APP_SIGNATURE_DOMAIN_CHANGED,
  TAG_MISMATCH,
];

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

/**
 * The hostname of an origin (or bare host), lowercase, in its ASCII form: an internationalised
 * name comes out as punycode (WHATWG URL parsing), never Unicode. No port. Undefined when there is
 * no hostname.
 */
export function asciiDomain(origin: string): string | undefined {
  for (const candidate of [origin, `https://${origin}`]) {
    try {
      const hostname = new URL(candidate).hostname;
      if (hostname) return hostname.toLowerCase();
    } catch {
      // not a URL: try it as a bare host
    }
  }
  return undefined;
}

/** What a received statement is checked against, by default: the built-in keys, now. */
export const statementContext = (
  keys: VerifyStatementKeys = BUILT_IN_VERIFY_STATEMENT_KEYS,
): VerifyStatementContext => ({ keys, nowS: Math.floor(Date.now() / 1000) });

/** An app's identity, with why the statement didn't establish it if it didn't. */
export interface CheckedAppIdentity {
  identity: AppIdentity;
  statementInvalid?: VerifyStatementInvalidReason;
}

/**
 * Who the app is, from a message the Relay delivered with its own `appMetadata` param
 * (`relayAppMetadata`): the same rules on Sign v2 as Sign v3's. Undefined when its
 * `relayAppMetadata.appSignature` is for another message: `sub` isn't the hash of `plaintext`, the
 * exact bytes the wallet decrypted (never a re-serialisation, which differs from what apps on other
 * SDKs encrypt). Any other claim, such as a `cth` older POC backends signed, is ignored.
 *
 * The identity comes only from WalletConnect's signed statement, `relayAppMetadata.statement`,
 * once it checks out in `ctx` (`@walletconnect/utils` `verifyStatement`) and the app's JWT is
 * signed by one of its keys: never from the Relay's plain fields. Otherwise there is none, with
 * `statementInvalid` saying why. Unsigned, or without `relayAppMetadata`: none. `isScam` comes from
 * the statement or the Relay's own `isScam`: flags only ever take trust away, so either counts.
 * `isSimilarTo` likewise: the statement's, else the Relay's. `organizationName` comes only from the
 * statement.
 */
export function checkAppIdentity(
  relayAppMetadata: Record<string, unknown> | undefined,
  plaintext: string | undefined,
  ctx: VerifyStatementContext = statementContext(),
): CheckedAppIdentity | undefined {
  if (!relayAppMetadata || typeof relayAppMetadata !== "object") return { identity: {} };
  const relaySimilarTo = str(relayAppMetadata.isSimilarTo);
  const screening: AppIdentity = {
    ...(relayAppMetadata.isScam === true && { isScam: true }),
    ...(relaySimilarTo && { isSimilarTo: relaySimilarTo }),
  };
  const jwt = str(relayAppMetadata.appSignature);
  // unsigned: no identity, whatever else the Relay sent, only its scam and look-alike flags
  if (!jwt) return { identity: screening };
  const claims = decodeAppSignatureClaims(jwt);
  const bound = !!claims && plaintext !== undefined && claims.sub === hashPlaintext(plaintext);
  if (!bound) return undefined;

  const checked = (():
    | { statement: VerifiedStatement }
    | { invalid: VerifyStatementInvalidReason } => {
    if (!claims.iss) return { invalid: "statement_malformed" };
    const jws = str(relayAppMetadata.statement);
    if (!jws) return { invalid: "statement_missing" };
    const result = verifyStatement(jws, claims.iss, ctx);
    if ("invalid" in result) return result;
    if (!isSignedByStatementKey(jwt, result.statement)) {
      return { invalid: "statement_app_key_mismatch" };
    }
    return result;
  })();
  if ("invalid" in checked) return { identity: screening, statementInvalid: checked.invalid };

  const st = checked.statement;
  const domain = asciiDomain(st.domain);
  return {
    identity: {
      ...(domain && { domain }),
      ...(st.name && { name: st.name }),
      ...(st.organizationName && { organizationName: st.organizationName }),
      ...(st.icon && { icon: st.icon }),
      ...((screening.isScam || st.isScam) && { isScam: true }),
      ...((st.isSimilarTo || screening.isSimilarTo) && {
        isSimilarTo: st.isSimilarTo || screening.isSimilarTo,
      }),
    },
  };
}

/** {@link checkAppIdentity}'s `identity` alone. */
export function appIdentityFrom(
  relayAppMetadata: Record<string, unknown> | undefined,
  plaintext: string | undefined,
  ctx: VerifyStatementContext = statementContext(),
): AppIdentity | undefined {
  return checkAppIdentity(relayAppMetadata, plaintext, ctx)?.identity;
}

/**
 * The domain a received message's App Signature is for: its `iss`. Undefined when unsigned. The
 * Relay only delivers a signature it accepted, so `iss` is a domain it verified; only use it once
 * {@link checkAppIdentity} checked `sub`.
 */
export function signedDomain(
  relayAppMetadata: Record<string, unknown> | undefined,
): string | undefined {
  if (!relayAppMetadata || typeof relayAppMetadata !== "object") return undefined;
  const jwt = str(relayAppMetadata.appSignature);
  return jwt ? decodeAppSignatureClaims(jwt)?.iss : undefined;
}

/** Why a wallet dropped a request on a session pinned to a domain. */
export type PinnedDomainRefusal =
  | { code: "app_signature_required"; domain: string }
  | { code: "app_signature_domain_changed"; domain: string; signedBy: string };

/**
 * Wallet side: a session stays signed. It is pinned to the first domain that signs on it: the
 * proposal's (or authenticate request's) `iss` if it was signed, else the `iss` of the first
 * accepted signed request. Once pinned, a request that is unsigned, or signed for another domain,
 * is refused. Before, an unsigned request passes, with no identity. `signedBy` is the request's
 * {@link signedDomain}. `pin` is the domain to persist when this request pinned the session.
 */
export function checkPinnedDomain(
  pinned: string | undefined,
  signedBy: string | undefined,
): { pin?: string; refusal?: PinnedDomainRefusal } {
  if (!pinned) return signedBy ? { pin: signedBy } : {};
  if (!signedBy) return { refusal: { code: "app_signature_required", domain: pinned } };
  if (signedBy !== pinned) {
    return { refusal: { code: "app_signature_domain_changed", domain: pinned, signedBy } };
  }
  return {};
}

/**
 * An app's metadata as a wallet keeps and sees it: `name`, `url`, `icons` and `organizationName`
 * from the verified `identity`, never what the app claimed, and empty ("", "", [], absent) without
 * one. `url` is `https://`
 * and the verified domain. `description`, `redirect` and the deprecated `verifyUrl` stay the app's
 * own.
 */
export function withIdentity(
  metadata: Partial<SignClientTypes.Metadata> | undefined,
  identity: AppIdentity = {},
): SignClientTypes.Metadata {
  const { description, redirect, verifyUrl } = metadata ?? {};
  return {
    name: identity.name ?? "",
    description: description ?? "",
    url: identity.domain ? `https://${identity.domain}` : "",
    icons: identity.icon ? [identity.icon] : [],
    ...(identity.organizationName && { organizationName: identity.organizationName }),
    ...(verifyUrl && { verifyUrl }),
    ...(redirect && { redirect }),
  };
}

/** A proposal as a wallet sees it: no legacy attestation, no pinned domain. */
export function walletProposal(p: ProposalTypes.Struct): ProposalTypes.WalletStruct {
  const { attestation: _a, encryptedId: _e, appDomain: _d, ...rest } = p;
  return rest;
}

/** The app refused to sign, so the message isn't sent. */
export class AppSignatureError extends Error {
  public readonly code = "app_signature_failed";
  constructor(cause: unknown) {
    super(`app_signature_failed: ${(cause as Error)?.message ?? String(cause)}`);
  }
}

/** Why the Relay refused a request for its App Signature (Verify v4). */
export const APP_SIGNATURE_REFUSALS = ["app_signature_required", "invalid_app_signature"] as const;
export type AppSignatureRefusal = (typeof APP_SIGNATURE_REFUSALS)[number];

/**
 * The Relay refused the request for its App Signature, with `403`: `app_signature_required` when
 * the app's domain requires signatures and none was sent, `invalid_app_signature` when the one
 * sent doesn't check out (`reason` says why, when the Relay said). Sending it again gets the same
 * answer, so `connect()` rejects with this instead of retrying.
 */
export class AppSignatureRefusedError extends Error {
  public readonly name = "AppSignatureRefusedError";
  public readonly status = 403;
  constructor(
    public readonly code: AppSignatureRefusal,
    public readonly reason?: string,
  ) {
    super(reason ? `${code}: ${reason}` : code);
  }
}

const isRefusal = (code: unknown): code is AppSignatureRefusal =>
  APP_SIGNATURE_REFUSALS.includes(code as AppSignatureRefusal);

/**
 * `error` as an {@link AppSignatureRefusedError} when it is the Relay refusing an App Signature:
 * core's `PublishFailedError` (Sign v2 over HTTP, `error` the Relay's code), or the v3 SDK's
 * `forbidden` error, whose message carries the Relay's code.
 */
export function appSignatureRefusal(error: unknown): AppSignatureRefusedError | undefined {
  if (error instanceof AppSignatureRefusedError) return error;
  const e = error as { code?: unknown; error?: unknown; reason?: unknown; message?: unknown };
  if (isRefusal(e?.error)) {
    const reason = typeof e.reason === "string" && e.reason !== e.error ? e.reason : undefined;
    return new AppSignatureRefusedError(e.error, reason);
  }
  if (e?.code === "forbidden" && typeof e.message === "string") {
    const code = APP_SIGNATURE_REFUSALS.find((c) =>
      new RegExp(`\\b${c}\\b`).test(e.message as string),
    );
    if (code) return new AppSignatureRefusedError(code);
  }
  return undefined;
}

/**
 * Sign v2: the app's App Signature for one outgoing request. `sub` covers `requestJson`, the
 * plaintext that gets encrypted: `safeJsonStringify(payload)`, which `crypto.encode` also uses.
 * The app's backend sees this plaintext, so it signs only what it has checked. A wallet hashes the
 * exact bytes it decrypts, so it recomputes `sub` whatever the serialisation. Older JS wallets
 * hashed `JSON.stringify` of what they decoded instead, which gives the same bytes only for a
 * payload that survives a JSON round trip. No claim covers the encrypted envelope: the
 * backend couldn't check one, and the wallet's `sub` check binds the signature to the content.
 */
export async function signV2Request(
  options: Verify.AppSignatureOptions,
  payload: { id: number; method: string },
  logger?: { warn: (msg: string) => void },
): Promise<string> {
  const requestJson = safeJsonStringify(payload);
  if (!legacyRecomputes(requestJson)) {
    logger?.warn(
      "App Signature: this payload doesn't survive a JSON round trip, so older wallets hash other bytes than sub covers and drop it",
    );
  }
  let appSignature: unknown;
  try {
    ({ appSignature } = await options.callback({
      request: payload as unknown as Record<string, unknown>,
      requestJson,
    }));
  } catch (e) {
    throw new AppSignatureError(e);
  }
  if (typeof appSignature !== "string" || !appSignature) {
    throw new AppSignatureError("the callback returned no appSignature");
  }
  return appSignature;
}

/** Does an older wallet's `JSON.stringify(decoded)` give back exactly these bytes, which `sub` covers? */
export function legacyRecomputes(plaintext: string): boolean {
  try {
    return JSON.stringify(safeJsonParse(plaintext)) === plaintext;
  } catch {
    return false;
  }
}
