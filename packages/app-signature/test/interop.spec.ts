import { createPrivateKey, generateKeyPairSync, sign as nodeSign } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decodeAppSignatureClaims,
  hashPlaintext as sdkHashPlaintext,
  isAppSignatureExpired,
  isSignedByStatementKey,
  jwkThumbprint as sdkThumbprint,
  verifyStatement,
} from "@walletconnect/utils";
import {
  basicPolicy,
  createAppSigner,
  hashPlaintext,
  jwkThumbprint,
  verifyAppSignature,
  type AppSignaturePublicJwk,
} from "../src/index.js";
import { RELAY, relayKey, relayStyleJwt } from "./shared.js";

const signAll = () => true;
const user = { id: "u1" };

/** The Relay's signer: key 1, kid k1, its domain and clock. */
function relaySigner(overrides: Partial<Parameters<typeof createAppSigner>[0]> = {}) {
  return createAppSigner({
    domain: RELAY.DOMAIN,
    key: relayKey(1, "k1").privateJwk,
    policy: signAll,
    lifetimeSeconds: 300,
    now: () => RELAY.NOW,
    ...overrides,
  });
}

const relayDomains = { [RELAY.DOMAIN]: [{ jwk: relayKey(1, "k1").publicJwk, validFrom: 0 }] };

describe("the Relay's checks, with its test vectors", () => {
  it("accepts what the helper signs: claims as the Relay's good_jwt", async () => {
    const { appSignature, claims } = await relaySigner().sign({
      requestJson: RELAY.PAYLOAD,
      cnx: RELAY.CONNECTION,
      user,
    });
    // good_jwt's claims: iss, sub = hash(PAYLOAD), exp = NOW + 300, cnx = CONNECTION
    expect(claims).toEqual({
      iss: RELAY.DOMAIN,
      sub: "9VGRfM0qfQZDnY1jDyku1iX-FcrAes6W1iwnYrQ2AnM",
      exp: RELAY.NOW + 300,
      cnx: RELAY.CONNECTION,
    });
    expect(claims.sub).toBe(hashPlaintext(RELAY.PAYLOAD));
    const header = JSON.parse(Buffer.from(appSignature.split(".")[0], "base64url").toString());
    expect(header).toEqual({ alg: "ES384", typ: "JWT", kid: "k1" });
    expect(
      verifyAppSignature(appSignature, {
        domains: relayDomains,
        requestJson: RELAY.PAYLOAD,
        cnx: RELAY.CONNECTION,
        origin: `https://${RELAY.DOMAIN}`,
        nowS: RELAY.NOW,
      }),
    ).toEqual({ valid: true, claims, kid: "k1" });
  });

  it("verifies a JWT made the way the Relay's tests make one (RFC 6979, serde_json)", () => {
    const jwt = relayStyleJwt(
      1,
      { alg: "ES384", kid: "k1" },
      {
        iss: RELAY.DOMAIN,
        sub: hashPlaintext(RELAY.PAYLOAD),
        exp: RELAY.NOW + 300,
        cnx: RELAY.CONNECTION,
      },
    );
    const opts = {
      domains: relayDomains,
      requestJson: RELAY.PAYLOAD,
      cnx: RELAY.CONNECTION,
      nowS: RELAY.NOW,
    };
    expect(verifyAppSignature(jwt, opts).valid).toBe(true);
    // signed by key 2: bad_signature, as rejects_a_bad_signature
    const other = relayStyleJwt(
      2,
      { alg: "ES384", kid: "k1" },
      { iss: RELAY.DOMAIN, sub: hashPlaintext(RELAY.PAYLOAD), exp: RELAY.NOW + 300 },
    );
    expect(verifyAppSignature(other, { ...opts, cnx: undefined })).toEqual({
      valid: false,
      reason: "bad_signature",
    });
  });

  it("refuses as the Relay does, reason by reason", async () => {
    const sign = (o: Partial<Parameters<typeof createAppSigner>[0]> = {}, cnx = RELAY.CONNECTION) =>
      relaySigner(o)
        .sign({ requestJson: RELAY.PAYLOAD, cnx, user })
        .then((r) => r.appSignature);
    const check = (jwt: string, o: object = {}) =>
      verifyAppSignature(jwt, {
        domains: relayDomains,
        requestJson: RELAY.PAYLOAD,
        cnx: RELAY.CONNECTION,
        nowS: RELAY.NOW,
        ...o,
      });
    const good = await sign();
    // expired: exp + 60 <= now
    expect(check(good, { nowS: RELAY.NOW + 300 + 59 }).valid).toBe(true);
    expect(check(good, { nowS: RELAY.NOW + 300 + 60 })).toMatchObject({ reason: "expired" });
    // exp_too_far: more than 10 minutes ahead (the helper caps itself below that)
    expect(check(good, { nowS: RELAY.NOW - 301 })).toMatchObject({ reason: "exp_too_far" });
    expect(check(good, { origin: "https://evil.example" })).toMatchObject({
      reason: "origin_mismatch",
    });
    expect(check(good, { requestJson: `${RELAY.PAYLOAD} ` })).toMatchObject({
      reason: "sub_mismatch",
    });
    expect(check(good, { cnx: "17345613480923456790" })).toMatchObject({
      reason: "connection_mismatch",
    });
    expect(
      check(good, { domains: { "other.example.com": relayDomains[RELAY.DOMAIN] } }),
    ).toMatchObject({ reason: "domain_not_in_organization" });
    expect(
      check(good, { domains: { [RELAY.DOMAIN]: [{ jwk: relayKey(1, "k2").publicJwk }] } }),
    ).toMatchObject({ reason: "unknown_key" });
    expect(
      check(good, {
        domains: {
          [RELAY.DOMAIN]: [{ jwk: relayKey(1, "k1").publicJwk, validFrom: RELAY.NOW + 1 }],
        },
      }),
    ).toMatchObject({ reason: "key_not_yet_valid" });
    expect(check(await sign({ key: relayKey(2, "k1").privateJwk }))).toMatchObject({
      reason: "bad_signature",
    });
    // no kid: every key of the domain is tried
    const noKid = await sign({ key: relayKey(1).privateJwk });
    expect(check(noKid).valid).toBe(true);
  });

  it("refuses ES256 and P-256 keys: ES384 only", async () => {
    const claims = {
      iss: RELAY.DOMAIN,
      sub: hashPlaintext(RELAY.PAYLOAD),
      exp: RELAY.NOW + 300,
      cnx: RELAY.CONNECTION,
    };
    const opts = {
      requestJson: RELAY.PAYLOAD,
      cnx: RELAY.CONNECTION,
      nowS: RELAY.NOW,
    };
    // a valid ES256 JWT by a P-256 key the domain publishes
    const p256 = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const p256Jwk = { ...(p256.publicKey.export({ format: "jwk" }) as any), kid: "k1" };
    const es256 = jws(p256.privateKey, { alg: "ES256", kid: "k1" }, claims, "sha256");
    expect(verifyAppSignature(es256, { ...opts, domains: { [RELAY.DOMAIN]: [p256Jwk] } })).toEqual({
      valid: false,
      reason: "unsupported_alg",
    });
    // an ES384 header over a P-256 signature: refused for its size
    const mislabeled = jws(p256.privateKey, { alg: "ES384", kid: "k1" }, claims, "sha256");
    expect(
      verifyAppSignature(mislabeled, { ...opts, domains: { [RELAY.DOMAIN]: [p256Jwk] } }),
    ).toEqual({ valid: false, reason: "malformed" });
    // a P-384 key published with another alg verifies nothing
    const good = relayStyleJwt(1, { alg: "ES384", kid: "k1" }, claims);
    const es256Labeled = { ...relayKey(1, "k1").publicJwk, alg: "ES256" } as any;
    expect(
      verifyAppSignature(good, { ...opts, domains: { [RELAY.DOMAIN]: [es256Labeled] } }),
    ).toEqual({ valid: false, reason: "bad_signature" });
    // and the signer won't take a P-256 key
    expect(() => relaySigner({ key: p256.privateKey })).toThrow(/P-384/);
  });

  it("binds a proposal to its bindingPub", async () => {
    const { appSignature } = await relaySigner({
      policy: basicPolicy({ methods: {} }),
    }).sign({
      requestJson: `{"id":1,"jsonrpc":"2.0","method":"wc_sessionCreate","params":{}}`,
      cnx: RELAY.BINDING_PUB,
      user,
    });
    expect(decodeAppSignatureClaims(appSignature)).toMatchObject({ iss: RELAY.DOMAIN });
    expect(
      verifyAppSignature(appSignature, {
        domains: relayDomains,
        cnx: RELAY.BINDING_PUB,
        nowS: RELAY.NOW,
      }).valid,
    ).toBe(true);
  });
});

describe("the wallet SDK's checks (@walletconnect/utils)", () => {
  const requestJson = JSON.stringify({
    id: 1759313100123000,
    jsonrpc: "2.0",
    method: "wc_sessionRequest",
    params: {
      chainId: "eip155:1",
      request: { method: "personal_sign", params: ["0x68c3a9", "0xabc"] },
    },
  });

  it("hashes sub as wallets do, over the exact bytes", () => {
    for (const text of [requestJson, `{"a":"é☃𝄞"}`, `{ "spaced" : true }`]) {
      expect(hashPlaintext(text)).toBe(sdkHashPlaintext(text));
    }
  });

  it("makes a JWT a wallet accepts: sub, iss, and signed by a key the statement lists", async () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
    const signer = createAppSigner({
      domain: "app.example.com",
      key: privateKey,
      kid: "app-1",
      policy: signAll,
    });
    const { appSignature } = await signer.sign({ requestJson, user, cnx: "42" });
    const claims = decodeAppSignatureClaims(appSignature);
    expect(claims?.sub).toBe(sdkHashPlaintext(requestJson));
    expect(claims?.iss).toBe("app.example.com");
    // Not about to expire: the SDK would re-ask a retry otherwise.
    expect(isAppSignatureExpired(appSignature)).toBe(false);

    const publicJwk = privateKey.export({ format: "jwk" }) as AppSignaturePublicJwk & {
      d?: string;
    };
    delete publicJwk.d;
    const appJwk = { kty: "EC", crv: "P-384", x: publicJwk.x, y: publicJwk.y, kid: "app-1" };
    expect(jwkThumbprint(appJwk)).toBe(sdkThumbprint(appJwk));

    // WalletConnect's statement for the domain, signed by a statement key the wallet trusts.
    const stmtKey = generateKeyPairSync("ec", { namedCurve: "P-384" }).privateKey;
    const stmtJwk = stmtKey.export({ format: "jwk" }) as any;
    const nowS = Math.floor(Date.now() / 1000);
    const statement = jws(
      stmtKey,
      { alg: "ES384", typ: "wc-verify-statement+jwt", kid: "stmt-1" },
      {
        domain: "app.example.com",
        // as the organization service lists it: kid the key's thumbprint, not the app's own
        jwks: [{ ...appJwk, kid: sdkThumbprint(appJwk) }],
        isVerified: false,
        iat: nowS,
        exp: nowS + 600,
      },
    );
    const ctx = {
      keys: { "stmt-1": { kty: "EC", crv: "P-384", x: stmtJwk.x, y: stmtJwk.y } },
      nowS,
    };
    const verified = verifyStatement(statement, claims!.iss!, ctx);
    if ("invalid" in verified) throw new Error(verified.invalid);
    // signed under the app's own kid "app-1": every listed key is tried
    expect(isSignedByStatementKey(appSignature, verified.statement)).toBe(true);
    // the statement rejects a listed key whose kid isn't its thumbprint
    const mislabeled = jws(
      stmtKey,
      { alg: "ES384", typ: "wc-verify-statement+jwt", kid: "stmt-1" },
      { domain: "app.example.com", jwks: [appJwk], isVerified: false, iat: nowS, exp: nowS + 600 },
    );
    expect(verifyStatement(mislabeled, claims!.iss!, ctx)).toEqual({
      invalid: "statement_malformed",
    });

    // Another key's signature isn't the app's.
    const other = await createAppSigner({
      domain: "app.example.com",
      key: generateKeyPairSync("ec", { namedCurve: "P-384" }).privateKey,
      kid: "app-1",
      policy: signAll,
    }).sign({ requestJson, user });
    expect(isSignedByStatementKey(other.appSignature, verified.statement)).toBe(false);
  });
});

function jws(
  key: ReturnType<typeof createPrivateKey>,
  header: object,
  claims: object,
  hash = "sha384",
): string {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const input = `${b(header)}.${b(claims)}`;
  const sig = nodeSign(hash, Buffer.from(input), { key, dsaEncoding: "ieee-p1363" });
  return `${input}.${sig.toString("base64url")}`;
}
