import { createPrivateKey, generateKeyPairSync, sign as nodeSign, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  AppSignatureRefusedError,
  basicPolicy,
  createAppSigner,
  derToJose,
  generateAppSignatureKey,
  handleSignRequest,
  jwkThumbprint,
  MAX_SIGNER_LIFETIME_S,
  verifyAppSignature,
  type Policy,
  type SigningContext,
} from "../src/index.js";

const DOMAIN = "app.example.com";
const user = { id: "u1" };
const key = generateAppSignatureKey({ kid: "k1" });
const keys = { [DOMAIN]: [key.publicJwk] };

const rpc = (method: string, params: unknown = {}) =>
  JSON.stringify({ id: 1, jsonrpc: "2.0", method, params });
const sessionRequest = (method: string, params: unknown, chainId = "eip155:1") =>
  rpc("wc_sessionRequest", { chainId, request: { method, params } });

const signer = (policy: Policy = () => true, extra: object = {}) =>
  createAppSigner({ domain: DOMAIN, key: key.privateJwk, policy, ...extra });

async function refusal(p: Promise<unknown>) {
  const e = await p.then(
    () => undefined,
    (err) => err,
  );
  expect(e).toBeInstanceOf(AppSignatureRefusedError);
  return e as AppSignatureRefusedError;
}

describe("createAppSigner", () => {
  it("signs iss, sub, exp and cnx, with the key's thumbprint as kid, not the JWK's", async () => {
    const requestJson = sessionRequest("personal_sign", ["0x68", "0xabc"]);
    const s = signer(() => true, { now: () => 1000 });
    expect(s.kid).toBe(jwkThumbprint(key.publicJwk));
    expect(s.kid).not.toBe("k1");
    const { appSignature, claims } = await s.sign({ requestJson, cnx: "7", user });
    const header = JSON.parse(Buffer.from(appSignature.split(".")[0], "base64url").toString());
    expect(header).toEqual({ alg: "ES384", typ: "JWT", kid: jwkThumbprint(key.publicJwk) });
    expect(claims).toMatchObject({ iss: DOMAIN, exp: 1120, cnx: "7" });
    expect(
      verifyAppSignature(appSignature, {
        domains: keys,
        requestJson,
        cnx: "7",
        nowS: 1000,
      }).valid,
    ).toBe(true);
  });

  it("signs nothing without a signed-in user", async () => {
    for (const u of [undefined, null, false]) {
      const e = await refusal(signer().sign({ requestJson: rpc("wc_sessionPing"), user: u }));
      expect([e.code, e.status]).toEqual(["unauthenticated", 401]);
    }
  });

  it("never signs for another domain, nor for a call from another site", async () => {
    const requestJson = rpc("wc_sessionPing");
    expect((await refusal(signer().sign({ requestJson, user, domain: "evil.example" }))).code).toBe(
      "wrong_domain",
    );
    expect(
      (await refusal(signer().sign({ requestJson, user, origin: "https://evil.example" }))).code,
    ).toBe("origin_mismatch");
    await signer().sign({ requestJson, user, origin: `https://${DOMAIN}:443` });
    // several domains: the caller names one of them
    const multi = createAppSigner({
      domain: [DOMAIN, "www.example.com"],
      key: key.privateJwk,
      policy: () => true,
    });
    expect((await refusal(multi.sign({ requestJson, user }))).code).toBe("wrong_domain");
    const { claims } = await multi.sign({ requestJson, user, domain: "www.example.com" });
    expect(claims.iss).toBe("www.example.com");
    expect(() =>
      createAppSigner({
        domain: "https://App.example.com",
        key: key.privateJwk,
        policy: () => true,
      }),
    ).toThrow(/hostname/);
  });

  it("refuses an authenticate request for another domain", async () => {
    const auth = (domain: string) =>
      rpc("wc_sessionAuthenticate", { authPayload: { domain, uri: `https://${domain}` } });
    expect((await refusal(signer().sign({ requestJson: auth("evil.example"), user }))).code).toBe(
      "domain_mismatch",
    );
    await signer().sign({ requestJson: auth(DOMAIN), user });
  });

  it("checks cnx: a connectionId, or a connection request's bindingPub", async () => {
    const create = rpc("wc_sessionCreate");
    const bindingPub = "AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI";
    await signer().sign({ requestJson: create, cnx: bindingPub, user });
    expect((await refusal(signer().sign({ requestJson: create, user }))).code).toBe(
      "connection_mismatch",
    );
    expect((await refusal(signer().sign({ requestJson: create, cnx: "12", user }))).code).toBe(
      "connection_mismatch",
    );
    const ping = rpc("wc_sessionPing");
    expect((await refusal(signer().sign({ requestJson: ping, cnx: bindingPub, user }))).code).toBe(
      "connection_mismatch",
    );
    // A connectionId is the Relay's region digit then a u64: it can start with 0, up to 21 digits.
    for (const cnx of ["09178356979748733185", "118446744073709551615", "212"]) {
      await signer().sign({ requestJson: ping, cnx, user });
    }
    for (const cnx of ["0x12", "1a", "2184467440737095516150", "-12", "1 2"]) {
      expect((await refusal(signer().sign({ requestJson: ping, cnx, user }))).code).toBe(
        "connection_mismatch",
      );
    }
    // Sign v2 (no cnx) only when allowed
    await signer().sign({ requestJson: ping, user });
    expect(
      (
        await refusal(
          signer(() => true, { requireConnection: true }).sign({ requestJson: ping, user }),
        )
      ).code,
    ).toBe("connection_mismatch");
  });

  it("refuses what isn't JSON-RPC, or too large", async () => {
    for (const requestJson of ["nope", "[]", "1", `{"id":1}`]) {
      expect((await refusal(signer().sign({ requestJson, user }))).code).toBe("malformed_request");
    }
    const big = rpc("wc_sessionPing", { pad: "x".repeat(300 * 1024) });
    expect((await refusal(signer().sign({ requestJson: big, user }))).code).toBe(
      "request_too_large",
    );
  });

  it("gives the policy the parsed message, and fails closed", async () => {
    let seen: SigningContext | undefined;
    const requestJson = sessionRequest(
      "eth_sendTransaction",
      [{ from: "0x1", to: "0x2" }],
      "eip155:8453",
    );
    await signer((ctx) => {
      seen = ctx;
      return true;
    }).sign({ requestJson, cnx: "5", user });
    expect(seen).toMatchObject({
      kind: "request",
      method: "wc_sessionRequest",
      walletMethod: "eth_sendTransaction",
      walletParams: [{ from: "0x1", to: "0x2" }],
      chainId: "eip155:8453",
      cnx: "5",
      protocol: "v3",
      domain: DOMAIN,
      user,
    });
    // undefined, a reason, or a throw: refused
    for (const policy of [
      () => undefined,
      () => "no thanks",
      () => {
        throw new Error("db down");
      },
    ]) {
      const e = await refusal(signer(policy as Policy).sign({ requestJson, user }));
      expect(e.code).toBe("policy_refused");
      expect(e.status).toBe(403);
    }
    expect(await signer(() => true).check({ requestJson, user })).toBeUndefined();
    expect((await signer(() => "no").check({ requestJson, user }))?.reason).toBe("no");
  });

  it("classifies responses, which Sign v3 signs too", async () => {
    let kind: string | undefined;
    await signer((ctx) => {
      kind = ctx.kind;
      return true;
    }).sign({ requestJson: `{"id":3,"jsonrpc":"2.0","result":true}`, cnx: "1", user });
    expect(kind).toBe("response");
  });

  it("signs with a KMS callback, DER or raw, and checks it against publicJwk", async () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
    const pub = privateKey.export({ format: "jwk" }) as any;
    const publicJwk = {
      kty: "EC" as const,
      crv: "P-384" as const,
      x: pub.x,
      y: pub.y,
      kid: "kms-1",
    };
    const requestJson = rpc("wc_sessionPing");
    for (const dsaEncoding of ["der", "ieee-p1363"] as const) {
      const kms = createAppSigner({
        domain: DOMAIN,
        key: {
          // as AWS KMS Sign (MessageType RAW, ECDSA_SHA_384): DER
          sign: async (input) => nodeSign("sha384", input, { key: privateKey, dsaEncoding }),
          publicJwk,
        },
        policy: () => true,
      });
      expect(kms.kid).toBe(jwkThumbprint(publicJwk));
      const { appSignature } = await kms.sign({ requestJson, user });
      expect(
        verifyAppSignature(appSignature, { domains: { [DOMAIN]: [publicJwk] }, requestJson }).valid,
      ).toBe(true);
    }
    const wrong = createAppSigner({
      domain: DOMAIN,
      key: {
        sign: (input) =>
          nodeSign("sha384", input, {
            key: createPrivateKey({ key: key.privateJwk as any, format: "jwk" }),
            dsaEncoding: "ieee-p1363",
          }),
        publicJwk,
      },
      policy: () => true,
    });
    await expect(wrong.sign({ requestJson, user })).rejects.toThrow(/doesn't match/);
  });

  it("refuses bad options", () => {
    const opts = { domain: DOMAIN, key: key.privateJwk, policy: () => true };
    expect(() =>
      createAppSigner({ ...opts, lifetimeSeconds: MAX_SIGNER_LIFETIME_S + 1 }),
    ).toThrow();
    expect(() => createAppSigner({ ...opts, key: key.publicJwk as any })).toThrow();
    const ed = generateKeyPairSync("ed25519").privateKey;
    expect(() => createAppSigner({ ...opts, key: ed })).toThrow(/P-384/);
    expect(() => createAppSigner({ ...opts, policy: undefined as any })).toThrow(/policy/);
    // a KMS callback without its public JWK: no thumbprint for the header kid
    expect(() =>
      createAppSigner({ ...opts, key: { sign: async () => new Uint8Array(96) } as any }),
    ).toThrow(/publicJwk is required/);
  });
});

describe("derToJose", () => {
  it("converts DER to r ‖ s", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
    for (let i = 0; i < 20; i++) {
      const data = Buffer.from(`m${i}`);
      const der = nodeSign("sha384", data, { key: privateKey, dsaEncoding: "der" });
      const raw = derToJose(der);
      expect(raw.length).toBe(96);
      expect(verify("sha384", data, { key: publicKey, dsaEncoding: "ieee-p1363" }, raw)).toBe(true);
    }
    expect(() => derToJose(Buffer.from([1, 2, 3]))).toThrow();
  });
});

describe("handleSignRequest", () => {
  const s = signer(basicPolicy({ methods: { personal_sign: true } }));
  it("answers 200 with the signature, or the refusal's status", async () => {
    const ok = await handleSignRequest(
      s,
      { requestJson: sessionRequest("personal_sign", ["0x68", "0x1"]), cnx: "9" },
      { user },
    );
    expect(ok.status).toBe(200);
    expect(ok.body).toHaveProperty("appSignature");
    const no = await handleSignRequest(
      s,
      { requestJson: sessionRequest("eth_sign", ["0x1", "0x68"]) },
      { user },
    );
    expect(no).toEqual({
      status: 403,
      body: {
        error: "policy_refused",
        reason: "eth_sign isn't one of the methods this app asks for",
      },
    });
    expect((await handleSignRequest(s, {}, { user })).status).toBe(400);
    expect((await handleSignRequest(s, { requestJson: "{}" }, { user: undefined })).status).toBe(
      401,
    );
  });
});
