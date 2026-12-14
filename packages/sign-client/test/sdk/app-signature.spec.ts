import { describe, expect, it, vi } from "vitest";
import { createHash, generateKeyPairSync, sign, type KeyObject } from "crypto";
import { formatJsonRpcRequest } from "@walletconnect/jsonrpc-utils";
import { safeJsonParse, safeJsonStringify } from "@walletconnect/safe-json";
import { hashMessage, jwkThumbprint } from "@walletconnect/utils";
import { PublishFailedError } from "@walletconnect/core";
import { SignClient } from "../../src/index.js";
import { Engine } from "../../src/controllers/engine.js";

// The v3 SDK's errors as SignV3Error builds them (the v3 client is mocked out in test/sdk).
const v3Error = (code: string, message: string) =>
  Object.assign(new Error(`${code}: ${message}`), { code });
import {
  APP_SIGNATURE_DOMAIN_CHANGED,
  APP_SIGNATURE_MISMATCH,
  APP_SIGNATURE_REQUIRED,
  TAG_MISMATCH,
  AppSignatureError,
  AppSignatureRefusedError,
  appSignatureRefusal,
  appIdentityFrom,
  asciiDomain,
  checkAppIdentity,
  checkPinnedDomain,
  legacyRecomputes,
  signV2Request,
  signedDomain,
  statementContext,
  verifyContextOf,
  walletProposal,
  withIdentity,
} from "../../src/verification.js";

const b64u = (s: string) => createHash("sha256").update(s, "utf8").digest("base64url");
const jwt = (claims: object) =>
  ["{}", JSON.stringify(claims), "sig"].map((p) => Buffer.from(p).toString("base64url")).join(".");
const metadata = {
  name: "Self-asserted",
  description: "An app",
  url: "https://self-asserted.example",
  icons: ["https://self-asserted.example/i.png"],
  redirect: { native: "app://" },
};

describe("Verify v4 on Sign v2: what the app signs", () => {
  const payload = formatJsonRpcRequest(
    "wc_sessionRequest",
    { chainId: "eip155:1", request: { method: "personal_sign", params: ["0x68", "0xabc"] } },
    1759313100123000,
  );

  it("hands the callback the exact plaintext, and nothing about the envelope", async () => {
    let seen: any;
    await signV2Request(
      {
        callback: async (p) => {
          seen = p;
          return { appSignature: jwt({ sub: b64u(p.requestJson) }) };
        },
      },
      payload,
    );
    // crypto.encode encrypts safeJsonStringify(payload)
    expect(seen.requestJson).toBe(safeJsonStringify(payload));
    expect(seen.request).toBe(payload);
    expect(Object.keys(seen).sort()).toEqual(["request", "requestJson"]);
    // a legacy wallet hashes JSON.stringify of what it decodes: the same digest as sub, hex
    const decoded = safeJsonParse(seen.requestJson);
    expect(hashMessage(JSON.stringify(decoded))).toBe(
      Buffer.from(b64u(seen.requestJson), "base64url").toString("hex"),
    );
  });

  it("fails with app_signature_failed when the callback throws or returns nothing", async () => {
    const thrown = await signV2Request(
      {
        callback: async () => {
          throw new Error("denylisted");
        },
      },
      payload,
    ).catch((e) => e);
    expect(thrown).toBeInstanceOf(AppSignatureError);
    expect(thrown.code).toBe("app_signature_failed");
    const empty = await signV2Request(
      { callback: async () => ({ appSignature: "" }) },
      payload,
    ).catch((e) => e);
    expect(empty.code).toBe("app_signature_failed");
  });

  it("knows when a legacy wallet would hash other bytes", () => {
    expect(legacyRecomputes(safeJsonStringify(payload))).toBe(true);
    // safe-json writes a BigInt as "1n", and reads 17+ digit numbers back as BigInts
    expect(legacyRecomputes(safeJsonStringify({ id: 1, v: BigInt(1) }))).toBe(false);
    expect(legacyRecomputes('{"id":12345678901234567890}')).toBe(false);
  });
});

// Verify v4 statements: a test WalletConnect key the wallet trusts, and the app's key.
const statementKey = generateKeyPairSync("ec", { namedCurve: "P-384" });
const appKey = generateKeyPairSync("ec", { namedCurve: "P-384" });
const publicJwk = (k: KeyObject) => {
  const { kty, crv, x, y } = k.export({ format: "jwk" }) as Record<string, string>;
  return { kty, crv, x, y };
};
const TRUSTED = { "test-statement-1": publicJwk(statementKey.publicKey) };
const enc = (v: object | string) =>
  Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const jws = (key: KeyObject, header: object, claims: object, hash = "sha384") => {
  const input = `${enc(header)}.${enc(claims)}`;
  const sig = sign(hash, Buffer.from(input), { key, dsaEncoding: "ieee-p1363" });
  return `${input}.${sig.toString("base64url")}`;
};
/** The app key's `kid` in a statement: its RFC 7638 thumbprint. */
const APP_KID = jwkThumbprint(publicJwk(appKey.publicKey))!;
/** An App Signature by the app key, its `kid` the key's thumbprint. */
const appJwt = (claims: object, key: KeyObject = appKey.privateKey, kid: string = APP_KID) =>
  jws(key, { alg: "ES384", kid }, claims);
const nowS = () => Math.floor(Date.now() / 1000);
/** A valid statement's claims for `domain`: Business verified as "App" by "Example Inc.". */
const statementClaims = (domain: string, over: object = {}) => {
  const jwk = publicJwk(appKey.publicKey);
  return {
    domain,
    // The last two labels: right for the test domains, which have no multi-label public suffix.
    registrableDomain: domain.split(".").slice(-2).join("."),
    jwks: [{ ...jwk, kid: jwkThumbprint(jwk) }],
    isVerified: true,
    name: "App",
    organizationName: "Example Inc.",
    icon: "https://i",
    isScam: false,
    requireSignatures: false,
    iat: nowS(),
    exp: nowS() + 600,
    ...over,
  };
};
const statementOf = (
  claims: object,
  key: KeyObject = statementKey.privateKey,
  kid = "test-statement-1",
) => jws(key, { alg: "ES384", typ: "wc-verify-statement+jwt", kid }, claims);
const ctx = () => statementContext(TRUSTED);

describe("Verify v4 on Sign v2: what a wallet derives from the Relay's appMetadata", () => {
  const plaintext = '{"id":1,"jsonrpc":"2.0","method":"wc_sessionRequest","params":{}}';
  const DOMAIN = "app.example.com";
  const bound = { iss: DOMAIN, sub: b64u(plaintext) };
  /** As the Relay delivers it: the App Signature and the statement, nothing else. */
  const signed = (claims: object = bound, md: object = {}) => ({
    statement: statementOf(statementClaims(DOMAIN)),
    ...md,
    appSignature: appJwt(claims),
  });
  const check = (md: Record<string, unknown> | undefined) => checkAppIdentity(md, plaintext, ctx());

  it("takes the identity only from a valid statement", () => {
    expect(check(signed())).toEqual({
      identity: {
        domain: DOMAIN,
        name: "App",
        organizationName: "Example Inc.",
        icon: "https://i",
      },
    });
    // Plain identity fields an older Relay still sends are ignored.
    const stray = {
      origin: "https://bank.example",
      name: "Bank",
      organizationName: "Bank Ltd.",
      icon: "https://b",
    };
    expect(check(signed(bound, { ...stray, isVerified: false }))).toEqual(check(signed()));
    // Domain verified: the domain only, never a business name.
    const domainOnly = statementOf(
      statementClaims(DOMAIN, {
        isVerified: false,
        name: undefined,
        organizationName: undefined,
        icon: undefined,
      }),
    );
    expect(check(signed(bound, { statement: domainOnly }))?.identity).toEqual({ domain: DOMAIN });
  });

  it("keeps scam flags from the Relay or the statement", () => {
    const verified = check(signed())!.identity;
    const relayWarns = check(signed(bound, { isScam: true, isSimilarTo: "app.exarnple.com" }));
    expect(relayWarns?.identity).toEqual({
      ...verified,
      isScam: true,
      isSimilarTo: "app.exarnple.com",
    });
    const flagged = statementOf(statementClaims(DOMAIN, { isScam: true }));
    expect(check(signed(bound, { statement: flagged }))?.identity).toEqual({
      ...verified,
      isScam: true,
    });
  });

  it("prefers the statement's isSimilarTo, else the Relay's", () => {
    const verified = check(signed())!.identity;
    expect(verified.isSimilarTo).toBeUndefined();
    const lookalike = statementOf(statementClaims(DOMAIN, { isSimilarTo: "app.uniswap.org" }));
    expect(check(signed(bound, { statement: lookalike }))?.identity).toEqual({
      ...verified,
      isSimilarTo: "app.uniswap.org",
    });
    const both = check(signed(bound, { statement: lookalike, isSimilarTo: "relay.example" }));
    expect(both?.identity.isSimilarTo).toBe("app.uniswap.org");
    // unsigned: only the Relay's flags
    expect(check({ isSimilarTo: "relay.example" })).toEqual({
      identity: { isSimilarTo: "relay.example" },
    });
    expect(verifyContextOf(check(signed(bound, { statement: lookalike }))!.identity)).toMatchObject(
      { verified: { isSimilarTo: "app.uniswap.org" } },
    );
    expect(verifyContextOf(verified).verified).not.toHaveProperty("isSimilarTo");
  });

  it("surfaces organizationName from the statement only", () => {
    const identity = check(signed())!.identity;
    expect(identity.organizationName).toBe("Example Inc.");
    expect(verifyContextOf(identity).verified.organizationName).toBe("Example Inc.");
    expect(withIdentity(metadata, identity).organizationName).toBe("Example Inc.");
    // a statement without one, and the Relay's or the app's own: none
    const without = statementOf(statementClaims(DOMAIN, { organizationName: undefined }));
    const none = check(signed(bound, { statement: without, organizationName: "Relay Inc." }))!;
    expect(none.identity).not.toHaveProperty("organizationName");
    expect(verifyContextOf(none.identity).verified).not.toHaveProperty("organizationName");
    expect(
      withIdentity({ ...metadata, organizationName: "Self Inc." }, none.identity),
    ).not.toHaveProperty("organizationName");
  });

  it("fills verifyContext from the identity", () => {
    expect(verifyContextOf(check(signed())!.identity)).toEqual({
      verified: {
        origin: `https://${DOMAIN}`,
        validation: "VALID",
        verifyUrl: "https://verify.walletconnect.org",
        isScam: false,
        organizationName: "Example Inc.",
      },
    });
    expect(verifyContextOf({ isScam: true }, "https://verify.walletconnect.com")).toEqual({
      verified: {
        origin: "",
        validation: "UNKNOWN",
        verifyUrl: "https://verify.walletconnect.com",
        isScam: true,
      },
    });
  });

  it("gives no identity when the statement doesn't check out", () => {
    const warnings = { isScam: true, isSimilarTo: "bank.example" };
    const reason = (md: object, claims: object = bound) => {
      const checked = check(signed(claims, { ...warnings, ...md }));
      expect(checked?.identity).toEqual({ isScam: true, isSimilarTo: "bank.example" });
      return checked?.statementInvalid;
    };
    expect(reason({ statement: undefined })).toBe("statement_missing");
    expect(reason({ statement: "garbage" })).toBe("statement_malformed");
    // a tampered field: the Relay changed the name inside it
    const [h, , sig] = statementOf(statementClaims(DOMAIN)).split(".");
    const tampered = [h, enc(statementClaims(DOMAIN, { name: "Bank" })), sig].join(".");
    expect(reason({ statement: tampered })).toBe("statement_bad_signature");
    // signed by a key the wallet doesn't trust, under a trusted kid or another one
    const other = generateKeyPairSync("ec", { namedCurve: "P-384" }).privateKey;
    expect(reason({ statement: statementOf(statementClaims(DOMAIN), other) })).toBe(
      "statement_bad_signature",
    );
    expect(reason({ statement: statementOf(statementClaims(DOMAIN), other, "other") })).toBe(
      "statement_unknown_key",
    );
    // expired, beyond the 60 s of skew
    const expired = statementClaims(DOMAIN, { exp: nowS() - 61 });
    expect(reason({ statement: statementOf(expired) })).toBe("statement_expired");
    // for another domain than the JWT's iss
    expect(reason({ statement: statementOf(statementClaims("other.example.com")) })).toBe(
      "statement_domain_mismatch",
    );
    // a listed key whose kid isn't its thumbprint: another key's, the app's own, or none
    const jwk = publicJwk(appKey.publicKey);
    const otherJwk = publicJwk(generateKeyPairSync("ec", { namedCurve: "P-384" }).publicKey);
    for (const jwks of [
      [{ ...jwk, kid: jwkThumbprint(otherJwk) }],
      [{ ...jwk, kid: "app-1" }],
      [jwk],
      [{ ...jwk, kid: APP_KID }, otherJwk],
    ]) {
      expect(reason({ statement: statementOf(statementClaims(DOMAIN, { jwks })) })).toBe(
        "statement_malformed",
      );
    }
    // a leftover `keys` list is ignored: it never vouches for a key `jwks` doesn't carry
    const leftover = statementOf(statementClaims(DOMAIN, { keys: [jwkThumbprint(otherJwk)] }));
    expect(check(signed(bound, { statement: leftover }))?.statementInvalid).toBeUndefined();
    // isVerified missing, or not a boolean (the old `tier` string)
    for (const isVerified of [undefined, "verified", 1, null]) {
      expect(reason({ statement: statementOf(statementClaims(DOMAIN, { isVerified })) })).toBe(
        "statement_malformed",
      );
    }
    // no projectId is needed, and a leftover `blocked` or `projectId` is ignored
    const legacy = statementOf(statementClaims(DOMAIN, { projectId: "other", blocked: true }));
    expect(check(signed(bound, { statement: legacy }))?.statementInvalid).toBeUndefined();
    // the app's JWT signed by a key the statement doesn't list: sub still checks out
    const stranger = generateKeyPairSync("ec", { namedCurve: "P-384" }).privateKey;
    const checked = checkAppIdentity(
      { ...signed(), ...warnings, appSignature: appJwt(bound, stranger) },
      plaintext,
      ctx(),
    );
    expect(checked).toEqual({
      identity: { isScam: true, isSimilarTo: "bank.example" },
      statementInvalid: "statement_app_key_mismatch",
    });
    // ES256 is never accepted: not for the statement, even under a trusted P-256 key ...
    const p256 = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const es256Statement = jws(
      p256.privateKey,
      { alg: "ES256", typ: "wc-verify-statement+jwt", kid: "p256" },
      statementClaims(DOMAIN),
      "sha256",
    );
    expect(
      checkAppIdentity(
        { ...signed(), ...warnings, statement: es256Statement },
        plaintext,
        statementContext({ ...TRUSTED, p256: publicJwk(p256.publicKey) }),
      ),
    ).toEqual({
      identity: { isScam: true, isSimilarTo: "bank.example" },
      statementInvalid: "statement_malformed",
    });
    // ... nor for the app's JWT, even when the statement lists its P-256 key
    const p256Jwk = publicJwk(p256.publicKey);
    const p256Kid = jwkThumbprint(p256Jwk);
    const listsP256 = statementOf(
      statementClaims(DOMAIN, { jwks: [{ ...p256Jwk, kid: p256Kid }] }),
    );
    const es256App = jws(p256.privateKey, { alg: "ES256", kid: p256Kid }, bound, "sha256");
    expect(
      checkAppIdentity(
        { ...signed(), ...warnings, statement: listsP256, appSignature: es256App },
        plaintext,
        ctx(),
      ),
    ).toEqual({
      identity: { isScam: true, isSimilarTo: "bank.example" },
      statementInvalid: "statement_app_key_mismatch",
    });
    // the built-in list doesn't trust the test key
    expect(checkAppIdentity(signed(), plaintext)?.statementInvalid).toBe("statement_unknown_key");
  });

  it("gives the domain in ASCII, never Unicode", () => {
    // a Cyrillic look-alike of uniswap.org comes out as punycode
    expect(asciiDomain("https://app.unisw\u0430p.org")).toBe("app.xn--uniswp-7nf.org");
    expect(asciiDomain("https://app.xn--uniswp-7nf.org")).toBe("app.xn--uniswp-7nf.org");
    expect(asciiDomain("https://Swap.App.Uniswap.ORG:8443")).toBe("swap.app.uniswap.org");
    expect(asciiDomain("https://192.168.0.1")).toBe("192.168.0.1");
    expect(asciiDomain("app.example.com")).toBe("app.example.com");
  });

  it("checks the app's JWT only under its key's thumbprint as kid", () => {
    // the listed key's thumbprint: verified
    expect(check(signed())?.identity.domain).toBe(DOMAIN);
    // no kid, a kid of the app's own for the listed key, or the thumbprint of a key the
    // statement doesn't list (signed by it): no identity, though delivered
    const other = generateKeyPairSync("ec", { namedCurve: "P-384" });
    for (const appSignature of [
      jws(appKey.privateKey, { alg: "ES384" }, bound),
      appJwt(bound, undefined, "app-1"),
      appJwt(bound, other.privateKey, jwkThumbprint(publicJwk(other.publicKey))!),
    ]) {
      const checked = check({ ...signed(), appSignature });
      expect(checked?.identity).toEqual({});
      expect(checked?.statementInvalid).toBe("statement_app_key_mismatch");
    }
  });

  it("ignores a cth older backends still sign", () => {
    expect(check(signed({ ...bound, cth: b64u("anything") }))?.identity.domain).toBe(DOMAIN);
  });

  it("drops a message whose signature is for another one", () => {
    expect(check(signed({ ...bound, sub: b64u("other") }))).toBe(undefined);
    expect(check({ appSignature: "not a jwt" })).toBe(undefined);
    expect(appIdentityFrom({ appSignature: "not a jwt" }, plaintext)).toBe(undefined);
    expect(APP_SIGNATURE_MISMATCH).toEqual({ code: -32600, message: "app_signature_mismatch" });
  });

  it("has no identity, only the Relay's scam and look-alike flags, when unsigned", () => {
    expect(
      appIdentityFrom(
        {
          origin: "https://evil.example",
          name: "Bank",
          isScam: true,
          isSimilarTo: "bank.example",
          statement: statementOf(statementClaims("evil.example")),
        },
        plaintext,
      ),
    ).toEqual({ isScam: true, isSimilarTo: "bank.example" });
    expect(appIdentityFrom(undefined, plaintext)).toEqual({});
  });
});

describe("Verify v4 on Sign v2: a wallet hashes the bytes it decrypted", () => {
  // As an app on another SDK encrypts it: `\/` escaped, keys out of JS's order, `"jsonrpc"` last.
  const plaintext =
    '{"method":"wc_sessionRequest","id":1759313100123000,"params":{"chainId":"eip155:1",' +
    '"request":{"method":"personal_sign","params":["https:\\/\\/app.example","0xabc"]}},"jsonrpc":"2.0"}';
  const topic = "a".repeat(64);

  const wallet = (relayAppMetadata: Record<string, unknown>) => {
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    const client: any = {
      logger,
      signConfig: { disableRequestQueue: true },
      verifyStatementKeys: TRUSTED,
      auth: { authKeys: { keys: [] } },
      events: { emit: vi.fn() },
      session: { get: () => ({ topic, peer: { metadata: {} } }), update: vi.fn() },
      core: {
        crypto: { getPayloadType: () => 0, decodePlaintext: vi.fn().mockResolvedValue(plaintext) },
        history: { set: vi.fn() },
        relayer: { messages: { ack: vi.fn() } },
        verify: { resolve: vi.fn().mockResolvedValue(undefined) },
      },
    };
    const engine: any = new Engine(client);
    engine.isValidRequest = vi.fn();
    engine.setPendingSessionRequest = vi.fn();
    engine.emitSessionRequest = vi.fn();
    engine.sendError = vi.fn();
    const deliver = () =>
      engine.onRelayMessage({
        topic,
        message: "envelope",
        publishedAt: 0,
        relayAppMetadata,
        tag: 1108,
      });
    return { client, engine, deliver };
  };
  const signed = (sub: string) => ({
    statement: statementOf(statementClaims("app.example")),
    appSignature: appJwt({ iss: "app.example", sub }),
  });

  it("is a plaintext JSON.stringify would rewrite", () => {
    expect(JSON.stringify(JSON.parse(plaintext))).not.toBe(plaintext);
  });

  it("accepts a request whose sub covers the bytes the app encrypted", async () => {
    const { client, engine, deliver } = wallet(signed(b64u(plaintext)));
    await deliver();
    expect(engine.sendError).not.toHaveBeenCalled();
    expect(client.events.emit).not.toHaveBeenCalledWith(
      "app_signature_mismatch",
      expect.anything(),
    );
    const request = engine.emitSessionRequest.mock.calls[0][0];
    expect(request.id).toBe(1759313100123000);
    expect(request.params.request.params[0]).toBe("https://app.example");
    expect(request.verifyContext.verified).toMatchObject({
      origin: "https://app.example",
      validation: "VALID",
      isScam: false,
    });
    // It pinned the session, which now shows the verified identity as the app's metadata.
    expect(client.session.update).toHaveBeenCalledWith(topic, {
      appDomain: "app.example",
      peer: {
        metadata: {
          name: "App",
          description: "",
          url: "https://app.example",
          icons: ["https://i"],
          organizationName: "Example Inc.",
        },
      },
    });
  });

  it("shows no identity and tells the wallet when the Relay altered the statement", async () => {
    const md = signed(b64u(plaintext));
    const [h, , sig] = md.statement.split(".");
    const altered = {
      ...md,
      statement: [h, enc(statementClaims("app.example", { name: "Bank" })), sig].join("."),
    };
    const { client, engine, deliver } = wallet(altered);
    await deliver();
    expect(engine.emitSessionRequest.mock.calls[0][0].verifyContext.verified).toMatchObject({
      origin: "",
      validation: "UNKNOWN",
    });
    expect(client.session.update).toHaveBeenCalledWith(topic, {
      appDomain: "app.example",
      peer: { metadata: { name: "", description: "", url: "", icons: [] } },
    });
    expect(client.events.emit).toHaveBeenCalledWith("app_statement_invalid", {
      topic,
      id: 1759313100123000,
      method: "wc_sessionRequest",
      domain: "app.example",
      reason: "statement_bad_signature",
    });
  });

  it("drops a request whose sub covers other bytes", async () => {
    for (const sub of [b64u(JSON.stringify(JSON.parse(plaintext))), b64u("other")]) {
      const { client, engine, deliver } = wallet(signed(sub));
      await deliver();
      expect(engine.emitSessionRequest).not.toHaveBeenCalled();
      expect(engine.sendError).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1759313100123000, error: APP_SIGNATURE_MISMATCH }),
      );
      expect(client.events.emit).toHaveBeenCalledWith("app_signature_mismatch", {
        topic,
        id: 1759313100123000,
        method: "wc_sessionRequest",
      });
    }
  });
});

describe("Verify v4 on Sign v2: a session stays signed", () => {
  const topic = "b".repeat(64);
  let nextId = 1759313100123000;
  const request = () =>
    safeJsonStringify(
      formatJsonRpcRequest(
        "wc_sessionRequest",
        { chainId: "eip155:1", request: { method: "personal_sign", params: ["0x68", "0xabc"] } },
        nextId++,
      ),
    );
  const by = (iss: string, plaintext: string) => ({
    appSignature: jwt({ iss, sub: b64u(plaintext) }),
  });

  /** A wallet with one session, `appDomain` its pin; `deliver` hands it one request. */
  const wallet = (appDomain?: string) => {
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    const session: any = { topic, peer: { metadata: {} }, ...(appDomain && { appDomain }) };
    let plaintext = "";
    const client: any = {
      logger,
      signConfig: { disableRequestQueue: true },
      auth: { authKeys: { keys: [] } },
      events: { emit: vi.fn() },
      session: {
        get: () => session,
        update: vi.fn(async (_t: string, u: object) => Object.assign(session, u)),
      },
      core: {
        crypto: {
          getPayloadType: () => 0,
          decodePlaintext: vi.fn(async () => plaintext),
        },
        history: { set: vi.fn() },
        relayer: { messages: { ack: vi.fn() } },
        verify: { resolve: vi.fn().mockResolvedValue(undefined) },
      },
    };
    const engine: any = new Engine(client);
    engine.isValidRequest = vi.fn();
    engine.setPendingSessionRequest = vi.fn();
    engine.emitSessionRequest = vi.fn();
    engine.sendError = vi.fn();
    /** Delivers a request signed by `iss`, or unsigned; its id. */
    const deliver = async (iss?: string) => {
      plaintext = request();
      const relayAppMetadata = iss ? by(iss, plaintext) : undefined;
      await engine.onRelayMessage({
        topic,
        message: "envelope",
        publishedAt: 0,
        relayAppMetadata,
        tag: 1108,
      });
      return JSON.parse(plaintext).id as number;
    };
    const shown = () => engine.emitSessionRequest.mock.calls.map((c: any[]) => c[0].id);
    return { client, engine, session, deliver, shown };
  };

  it("pins to the first signing domain, and refuses unsigned or other domains after", () => {
    expect(checkPinnedDomain(undefined, undefined)).toEqual({});
    expect(checkPinnedDomain(undefined, "app.example")).toEqual({ pin: "app.example" });
    expect(checkPinnedDomain("app.example", "app.example")).toEqual({});
    expect(checkPinnedDomain("app.example", undefined)).toEqual({
      refusal: { code: "app_signature_required", domain: "app.example" },
    });
    expect(checkPinnedDomain("app.example", "evil.example")).toEqual({
      refusal: {
        code: "app_signature_domain_changed",
        domain: "app.example",
        signedBy: "evil.example",
      },
    });
    expect(APP_SIGNATURE_REQUIRED).toEqual({ code: -32600, message: "app_signature_required" });
    expect(APP_SIGNATURE_DOMAIN_CHANGED).toEqual({
      code: -32600,
      message: "app_signature_domain_changed",
    });
  });

  it("reads the domain from the signature's iss", () => {
    expect(signedDomain(by("app.example", "x"))).toBe("app.example");
    expect(signedDomain({ origin: "https://app.example" })).toBeUndefined();
    expect(signedDomain({ appSignature: jwt({ sub: "s" }) })).toBeUndefined();
    expect(signedDomain(undefined)).toBeUndefined();
  });

  it("on a pinned session, drops an unsigned request or one from another domain", async () => {
    const { client, engine, deliver, shown } = wallet("app.example");
    const ok = await deliver("app.example");
    expect(shown()).toEqual([ok]);

    const unsigned = await deliver();
    expect(shown()).toEqual([ok]);
    expect(engine.sendError).toHaveBeenCalledWith(
      expect.objectContaining({ id: unsigned, topic, error: APP_SIGNATURE_REQUIRED }),
    );
    expect(client.events.emit).toHaveBeenCalledWith("app_signature_required", {
      topic,
      id: unsigned,
      method: "wc_sessionRequest",
      domain: "app.example",
    });

    const other = await deliver("evil.example");
    expect(shown()).toEqual([ok]);
    expect(engine.sendError).toHaveBeenCalledWith(
      expect.objectContaining({ id: other, topic, error: APP_SIGNATURE_DOMAIN_CHANGED }),
    );
    expect(client.events.emit).toHaveBeenCalledWith("app_signature_domain_changed", {
      topic,
      id: other,
      method: "wc_sessionRequest",
      domain: "app.example",
      signedBy: "evil.example",
    });
    expect(client.session.update).not.toHaveBeenCalled();
  });

  it("before any signature, shows unsigned requests; the first signed one pins", async () => {
    const { client, engine, session, deliver, shown } = wallet();
    const first = await deliver();
    expect(shown()).toEqual([first]);
    expect(session.appDomain).toBeUndefined();

    const signed = await deliver("app.example");
    expect(shown()).toEqual([first, signed]);
    // persisted with the session, which takes the request's identity: none here, without a
    // statement
    expect(client.session.update).toHaveBeenCalledWith(topic, {
      appDomain: "app.example",
      peer: expect.objectContaining({
        metadata: expect.objectContaining({ name: "", url: "", icons: [] }),
      }),
    });
    expect(session.appDomain).toBe("app.example");

    await deliver();
    await deliver("evil.example");
    expect(shown()).toEqual([first, signed]);
    expect(engine.sendError.mock.calls.map((c: any[]) => c[0].error)).toEqual([
      APP_SIGNATURE_REQUIRED,
      APP_SIGNATURE_DOMAIN_CHANGED,
    ]);
  });

  it("after a restart, replays a signed request as it was delivered", async () => {
    const { client, engine, shown } = wallet("app.example");
    const signed = request();
    const unsigned = request();
    const plaintexts: Record<string, string> = { signed, unsigned };
    const deliveries: Record<string, object> = {
      signed: { tag: 1108, transportType: "relay", relayAppMetadata: by("app.example", signed) },
      unsigned: { tag: 1108, transportType: "relay" },
    };
    client.session.keys = [topic];
    client.core.crypto.decodePlaintext = vi.fn(
      async (_t: string, message: string) => plaintexts[message],
    );
    client.core.relayer.messages.getWithoutAck = () => ({ [topic]: ["signed", "unsigned"] });
    client.core.relayer.messages.getDelivery = (_t: string, message: string) => deliveries[message];
    engine.initialized = true;
    await engine.processPendingMessageEvents();
    expect(shown()).toEqual([JSON.parse(signed).id]);
    expect(engine.sendError).toHaveBeenCalledOnce();
    expect(engine.sendError).toHaveBeenCalledWith(
      expect.objectContaining({ id: JSON.parse(unsigned).id, error: APP_SIGNATURE_REQUIRED }),
    );
  });

  it("answers a dropped request with the error as is", async () => {
    const encode = vi.fn().mockResolvedValue("encoded");
    const client: any = {
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
      core: {
        crypto: { encode },
        history: { get: vi.fn().mockResolvedValue({ request: { method: "wc_sessionRequest" } }) },
        relayer: { publish: vi.fn().mockResolvedValue(undefined) },
      },
    };
    const engine: any = new Engine(client);
    for (const error of [APP_SIGNATURE_REQUIRED, APP_SIGNATURE_DOMAIN_CHANGED]) {
      await engine.sendError({ id: 1, topic, error }).catch(() => undefined);
      expect(encode).toHaveBeenLastCalledWith(
        topic,
        { id: 1, jsonrpc: "2.0", error },
        expect.anything(),
      );
    }
  });

  it("the app's proposal params can't set the pin, and wallets never see it", () => {
    const proposal = walletProposal({
      id: 1,
      expiryTimestamp: 2,
      relays: [{ protocol: "irn" }],
      proposer: { publicKey: "pk", metadata },
      requiredNamespaces: {},
      optionalNamespaces: {},
      pairingTopic: "t",
      appDomain: "app.example",
    });
    expect(proposal).not.toHaveProperty("appDomain");
  });
});

describe("Verify v4: what a wallet sees of an app", () => {
  it("keeps the app's deprecated verifyUrl", () => {
    const withVerifyUrl = { ...metadata, verifyUrl: "https://verify.walletconnect.org" };
    expect(withIdentity(withVerifyUrl).verifyUrl).toBe("https://verify.walletconnect.org");
  });

  it("never the app's own name, url or icons: the verified identity's, or empty", () => {
    expect(withIdentity(metadata)).toEqual({
      name: "",
      description: "An app",
      url: "",
      icons: [],
      redirect: { native: "app://" },
    });
    expect(
      withIdentity(metadata, { domain: "app.example.com", name: "App", icon: "https://i" }),
    ).toEqual({
      name: "App",
      description: "An app",
      url: "https://app.example.com",
      icons: ["https://i"],
      redirect: { native: "app://" },
    });
    // Domain verified only: the url, no name or icon.
    expect(withIdentity(metadata, { domain: "app.example.com" })).toMatchObject({
      name: "",
      url: "https://app.example.com",
      icons: [],
    });
    expect(withIdentity(undefined)).toEqual({ name: "", description: "", url: "", icons: [] });
    const proposal = walletProposal({
      id: 1,
      expiryTimestamp: 2,
      relays: [{ protocol: "irn" }],
      proposer: { publicKey: "pk", metadata: withIdentity(metadata) },
      requiredNamespaces: {},
      optionalNamespaces: {},
      pairingTopic: "t",
      attestation: "a",
      encryptedId: "e",
    });
    expect(proposal.proposer).toEqual({
      publicKey: "pk",
      metadata: {
        name: "",
        description: "An app",
        url: "",
        icons: [],
        redirect: { native: "app://" },
      },
    });
    expect(JSON.stringify(proposal)).not.toContain("self-asserted");
    expect(proposal).not.toHaveProperty("attestation");
  });
});

describe("Verify v4: the Relay refusing an App Signature", () => {
  it("reads the refusal from Sign v2's and Sign v3's errors", () => {
    const required = appSignatureRefusal(
      new PublishFailedError(403, "app_signature_required", "app_signature_required"),
    );
    expect(required).toBeInstanceOf(AppSignatureRefusedError);
    expect(required).toMatchObject({
      code: "app_signature_required",
      reason: undefined,
      status: 403,
    });
    expect(required?.message).toBe("app_signature_required");

    const invalid = appSignatureRefusal(
      new PublishFailedError(403, "bad_signature", "invalid_app_signature"),
    );
    expect(invalid).toMatchObject({ code: "invalid_app_signature", reason: "bad_signature" });
    expect(invalid?.message).toBe("invalid_app_signature: bad_signature");

    const v3 = appSignatureRefusal(v3Error("forbidden", "403 app_signature_required"));
    expect(v3).toMatchObject({ code: "app_signature_required" });
  });

  it("leaves every other error alone, transient ones included", () => {
    for (const error of [
      new PublishFailedError(403, "over limit", "blocked"),
      v3Error("forbidden", "403 not_member"),
      v3Error("network", "connection refused"),
      { code: 500, message: "internal" },
      new Error("Failed to publish custom payload, please try again."),
      undefined,
    ]) {
      expect(appSignatureRefusal(error)).toBeUndefined();
    }
  });

  // connectBoth on a stand-in client: v3 first, then the v2 fallback.
  const connectBoth = (v3Connect: () => Promise<unknown>, engineConnect = vi.fn()) => {
    const self = {
      engine: { connect: engineConnect },
      logger: { warn: vi.fn(), error: vi.fn() },
      cancelledV3: new Set<string>(),
    };
    const run = (SignClient.prototype as any).connectBoth.call(
      self,
      { connect: v3Connect },
      { optionalNamespaces: {} },
    );
    return { run, engineConnect };
  };

  it("rejects connect() on a v3 refusal, without offering v2", async () => {
    const { run, engineConnect } = connectBoth(() =>
      Promise.reject(v3Error("forbidden", "403 app_signature_required")),
    );
    const error = await run.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppSignatureRefusedError);
    expect(error.code).toBe("app_signature_required");
    expect(engineConnect).not.toHaveBeenCalled();
  });

  it("still falls back to v2 when v3 fails for another reason", async () => {
    const offer = { uri: "wc:x@2?symKey=k", approval: vi.fn() };
    const { run, engineConnect } = connectBoth(
      () => Promise.reject(v3Error("network", "connection refused")),
      vi.fn().mockResolvedValue(offer),
    );
    expect(await run).toBe(offer);
    expect(engineConnect).toHaveBeenCalledOnce();
  });
});

describe("Sign v2: a request must come under its method's tag", () => {
  const topic = "c".repeat(64);
  let nextId = 1759313100123000;

  /** A client that decrypts whatever `deliver` hands it, with `tagCheck` (enforce by default). */
  const client = (opts: { tagCheck?: string } = { tagCheck: "enforce" }) => {
    let plaintext = "";
    const c: any = {
      tagCheck: opts.tagCheck,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
      signConfig: { disableRequestQueue: true },
      auth: { authKeys: { keys: [] } },
      events: { emit: vi.fn() },
      session: { get: () => ({ topic, peer: { metadata: {} } }), update: vi.fn() },
      core: {
        crypto: { getPayloadType: () => 0, decodePlaintext: vi.fn(async () => plaintext) },
        history: { set: vi.fn(), resolve: vi.fn(), delete: vi.fn() },
        relayer: { messages: { ack: vi.fn() } },
        verify: { resolve: vi.fn().mockResolvedValue(undefined) },
      },
    };
    const engine: any = new Engine(c);
    engine.isValidRequest = vi.fn();
    engine.setPendingSessionRequest = vi.fn();
    engine.emitSessionRequest = vi.fn();
    engine.sendError = vi.fn();
    engine.onSessionPingRequest = vi.fn();
    engine.onSessionProposeRequest = vi.fn();
    engine.onRelayEventResponse = vi.fn();
    /** Delivers `payload` under `tag` (none when undefined) over `transportType`. */
    const deliver = async (
      payload: object,
      tag?: number,
      transportType: string | undefined = "relay",
    ) => {
      plaintext = safeJsonStringify(payload);
      await engine.onRelayMessage({
        topic,
        message: "envelope",
        publishedAt: 0,
        ...(transportType && { transportType }),
        ...(tag !== undefined && { tag }),
      });
    };
    const shown = () => engine.emitSessionRequest.mock.calls.map((call: any[]) => call[0].id);
    return { client: c, engine, deliver, shown };
  };
  const sessionRequest = () =>
    formatJsonRpcRequest(
      "wc_sessionRequest",
      { chainId: "eip155:1", request: { method: "personal_sign", params: ["0x68", "0xabc"] } },
      nextId++,
    );

  it("passes a wc_sessionRequest under 1108", async () => {
    const { engine, deliver, shown } = client();
    const request = sessionRequest();
    await deliver(request, 1108);
    expect(shown()).toEqual([request.id]);
    expect(engine.sendError).not.toHaveBeenCalled();
  });

  it("drops a wc_sessionRequest under another tag, and answers tag_mismatch", async () => {
    for (const tag of [1109, 1100, 1101, 1102, 1116, 1117, 0]) {
      const { client: c, engine, deliver, shown } = client();
      const request = sessionRequest();
      await deliver(request, tag);
      expect(shown()).toEqual([]);
      expect(engine.sendError).toHaveBeenCalledWith({
        id: request.id,
        topic,
        error: TAG_MISMATCH,
      });
      expect(c.events.emit).toHaveBeenCalledWith("tag_mismatch", {
        topic,
        id: request.id,
        method: "wc_sessionRequest",
        tag,
        expectedTag: 1108,
        reason: "tag_mismatch",
      });
    }
    expect(TAG_MISMATCH).toEqual({ code: -32600, message: "tag_mismatch" });
  });

  it("drops a request with no tag", async () => {
    const { client: c, engine, deliver, shown } = client();
    const request = sessionRequest();
    await deliver(request, undefined);
    expect(shown()).toEqual([]);
    expect(engine.sendError).toHaveBeenCalledWith(
      expect.objectContaining({ id: request.id, error: TAG_MISMATCH }),
    );
    expect(c.events.emit).toHaveBeenCalledWith("tag_mismatch", {
      topic,
      id: request.id,
      method: "wc_sessionRequest",
      expectedTag: 1108,
      reason: "tag_mismatch",
    });
    // A message event with no transport type is treated as relay-delivered.
    const { deliver: deliver2, shown: shown2 } = client();
    await deliver2(sessionRequest(), undefined, undefined);
    expect(shown2()).toEqual([]);
  });

  it("checks every method against its own tag", async () => {
    const ping = (id: number) => formatJsonRpcRequest("wc_sessionPing", {}, id);
    const { engine, deliver } = client();
    await deliver(ping(1), 1114);
    expect(engine.onSessionPingRequest).toHaveBeenCalledOnce();
    await deliver(ping(2), 1108);
    expect(engine.onSessionPingRequest).toHaveBeenCalledOnce();
    expect(engine.sendError).toHaveBeenLastCalledWith({ id: 2, topic, error: TAG_MISMATCH });

    // A proposal is refused like any other proposal the wallet won't show.
    const propose = (id: number) => formatJsonRpcRequest("wc_sessionPropose", {}, id);
    await deliver(propose(3), 1100);
    expect(engine.onSessionProposeRequest).toHaveBeenCalledOnce();
    await deliver(propose(4), 1108);
    expect(engine.onSessionProposeRequest).toHaveBeenCalledOnce();
    expect(engine.sendError).toHaveBeenLastCalledWith({
      id: 4,
      topic,
      error: TAG_MISMATCH,
      rpcOpts: { ttl: 300, prompt: false, tag: 1121 },
    });
  });

  it("lets responses through under any tag, or none", async () => {
    const { engine, deliver } = client();
    for (const tag of [1109, 1108, 1100, undefined]) {
      await deliver({ id: 1, jsonrpc: "2.0", result: true }, tag);
    }
    expect(engine.onRelayEventResponse).toHaveBeenCalledTimes(4);
    expect(engine.sendError).not.toHaveBeenCalled();
  });

  it("checks a request replayed after a restart like its original delivery", async () => {
    const { client: c, engine, shown } = client();
    const ok = sessionRequest();
    const bad = sessionRequest();
    const linked = sessionRequest();
    const envelopes: Record<string, object> = { ok, bad, linked };
    const deliveries: Record<string, object> = {
      ok: { tag: 1108, transportType: "relay" },
      bad: { tag: 1109, transportType: "relay" },
      linked: { transportType: "link_mode" },
    };
    c.session.keys = [topic];
    c.core.crypto.decodePlaintext = vi.fn(async (_t: string, message: string) =>
      safeJsonStringify(envelopes[message]),
    );
    c.core.relayer.messages.getWithoutAck = () => ({ [topic]: ["ok", "bad", "linked"] });
    c.core.relayer.messages.getDelivery = (_t: string, message: string) => deliveries[message];
    engine.initialized = true;
    await engine.processPendingMessageEvents();
    expect(shown()).toEqual([ok.id, linked.id]);
    expect(engine.sendError).toHaveBeenCalledOnce();
    expect(engine.sendError).toHaveBeenCalledWith(
      expect.objectContaining({ id: bad.id, error: TAG_MISMATCH }),
    );
  });

  it("observe (and an unset tagCheck) fires tag_mismatch and still shows the request", async () => {
    for (const tagCheck of ["observe", undefined]) {
      const { client: c, engine, deliver, shown } = client({ tagCheck });
      const request = sessionRequest();
      await deliver(request, 1109);
      expect(shown()).toEqual([request.id]);
      expect(engine.sendError).not.toHaveBeenCalled();
      expect(c.events.emit).toHaveBeenCalledWith("tag_mismatch", {
        topic,
        id: request.id,
        method: "wc_sessionRequest",
        tag: 1109,
        expectedTag: 1108,
        reason: "tag_mismatch",
      });
      expect(c.logger.debug).toHaveBeenCalledWith(
        expect.stringContaining("observed (tag_mismatch)"),
      );
      expect(c.logger.warn).not.toHaveBeenCalled();

      // A ping under another tag, or none, is handled too.
      const ping = formatJsonRpcRequest("wc_sessionPing", {}, nextId++);
      await deliver(ping, undefined);
      expect(engine.onSessionPingRequest).toHaveBeenCalledOnce();
      expect(engine.sendError).not.toHaveBeenCalled();
    }
  });

  it("off skips the check", async () => {
    const { client: c, engine, deliver, shown } = client({ tagCheck: "off" });
    const request = sessionRequest();
    await deliver(request, 1109);
    expect(shown()).toEqual([request.id]);
    expect(engine.sendError).not.toHaveBeenCalled();
    expect(c.events.emit).not.toHaveBeenCalledWith("tag_mismatch", expect.anything());
    expect(c.logger.debug).not.toHaveBeenCalledWith(expect.stringContaining("tag_mismatch"));
  });

  it("defaults tagCheck to observe on SignClient", () => {
    expect(new SignClient({ projectId: "test" }).tagCheck).toBe("observe");
    expect(new SignClient({ projectId: "test", tagCheck: "enforce" }).tagCheck).toBe("enforce");
  });

  it("doesn't check link mode, which skips the Relay and has no tag", async () => {
    const { engine, deliver, shown } = client();
    const request = sessionRequest();
    await deliver(request, undefined, "link_mode");
    expect(shown()).toEqual([request.id]);
    expect(engine.sendError).not.toHaveBeenCalled();
  });
});
