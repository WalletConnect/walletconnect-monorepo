import { describe, expect, it } from "vitest";
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "crypto";
import { readFileSync } from "fs";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa";

import {
  isSignedByStatementKey,
  jwkThumbprint,
  verifyStatement,
  type VerifiedStatement,
  type VerifyStatementJwk,
} from "../src";

// ML-DSA-44 (FIPS 204, pure, empty context) known answer, made by Node 24's built-in crypto: an
// App Signature (`iss` example.com) and the AKP public JWK it verifies under.
const FIXTURE = JSON.parse(
  readFileSync(new URL("./shared/mldsa44-fixture.json", import.meta.url), "utf8"),
) as { public_jwk: VerifyStatementJwk; jws: string; signature_bytes: number };

const enc = (v: object | Uint8Array) =>
  Buffer.from(v instanceof Uint8Array ? v : JSON.stringify(v)).toString("base64url");
const nowS = () => Math.floor(Date.now() / 1000);

/** A key that signs a JWS, and its public JWK. */
interface TestKey {
  jwk: VerifyStatementJwk;
  sign: (input: string) => Uint8Array;
}

function p384Key(): TestKey {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
  const { kty, crv, x, y } = publicKey.export({ format: "jwk" }) as Record<string, string>;
  return {
    jwk: { kty, crv, x, y },
    sign: (input) =>
      sign("sha384", Buffer.from(input), {
        key: privateKey as KeyObject,
        dsaEncoding: "ieee-p1363",
      }),
  };
}

function mlDsaKey(): TestKey {
  const { publicKey, secretKey } = ml_dsa44.keygen(randomBytes(32));
  return {
    jwk: { kty: "AKP", alg: "ML-DSA-44", pub: enc(publicKey) },
    sign: (input) => ml_dsa44.sign(secretKey, Buffer.from(input)),
  };
}

function jws(key: TestKey, header: object, claims: object) {
  const input = `${enc(header)}.${enc(claims)}`;
  return `${input}.${enc(key.sign(input))}`;
}

const DOMAIN = "example.com";

/** `jwk` with `kid` its thumbprint, as the organization service lists it. */
const withKid = (jwk: VerifyStatementJwk) => ({ ...jwk, kid: jwkThumbprint(jwk) });

/**
 * A statement for DOMAIN listing `appJwks` (each given `kid` its thumbprint unless `raw`), signed
 * by `key` under kid "stmt".
 */
function statementBy(key: TestKey, alg: string, appJwks: VerifyStatementJwk[], raw = false) {
  return jws(
    key,
    { alg, typ: "wc-verify-statement+jwt", kid: "stmt" },
    {
      domain: DOMAIN,
      jwks: raw ? appJwks : appJwks.map(withKid),
      isVerified: false,
      iat: nowS(),
      exp: nowS() + 600,
    },
  );
}

const verified = (statement: string, trusted: VerifyStatementJwk): VerifiedStatement => {
  const result = verifyStatement(statement, DOMAIN, { keys: { stmt: trusted }, nowS: nowS() });
  if ("invalid" in result) throw new Error(result.invalid);
  return result.statement;
};

const flipByte = (token: string, part: number, at: number) => {
  const parts = token.split(".");
  const bytes = Buffer.from(parts[part], "base64url");
  bytes[at] ^= 0x01;
  parts[part] = bytes.toString("base64url");
  return parts.join(".");
};

describe("Verify v4 ML-DSA-44", () => {
  it("verifies the known-answer App Signature, and fails it with one byte changed", () => {
    expect(Buffer.from(FIXTURE.jws.split(".")[2], "base64url").length).toBe(2420);
    const stmtKey = p384Key();
    const statement = verified(statementBy(stmtKey, "ES384", [FIXTURE.public_jwk]), stmtKey.jwk);
    expect(statement.jwks).toHaveLength(1);
    expect(statement.jwks[0].alg).toBe("ML-DSA-44");
    expect(isSignedByStatementKey(FIXTURE.jws, statement)).toBe(true);
    // a byte of the signature, at its start and its end, or of the claims
    expect(isSignedByStatementKey(flipByte(FIXTURE.jws, 2, 0), statement)).toBe(false);
    expect(isSignedByStatementKey(flipByte(FIXTURE.jws, 2, 2419), statement)).toBe(false);
    expect(isSignedByStatementKey(flipByte(FIXTURE.jws, 1, 3), statement)).toBe(false);
  });

  it("takes an ML-DSA-44 statement and an ES384 app key, and the reverse", () => {
    const stmtKey = mlDsaKey();
    const app = p384Key();
    const statement = verified(statementBy(stmtKey, "ML-DSA-44", [app.jwk]), stmtKey.jwk);
    const appJwt = jws(
      app,
      { alg: "ES384", kid: jwkThumbprint(app.jwk) },
      { iss: DOMAIN, sub: "s" },
    );
    expect(isSignedByStatementKey(appJwt, statement)).toBe(true);

    const ecStmt = p384Key();
    const pqApp = mlDsaKey();
    const both = verified(statementBy(ecStmt, "ES384", [app.jwk, pqApp.jwk]), ecStmt.jwk);
    expect(both.jwks.map((k) => k.alg)).toEqual(["ES384", "ML-DSA-44"]);
    const pqJwt = jws(pqApp, { alg: "ML-DSA-44", kid: jwkThumbprint(pqApp.jwk) }, { iss: DOMAIN });
    expect(isSignedByStatementKey(pqJwt, both)).toBe(true);
  });

  it("picks the algorithm from the header: a key of another algorithm never verifies", () => {
    const ec = p384Key();
    const pq = mlDsaKey();
    const check = (statement: string, trusted: VerifyStatementJwk) => {
      const r = verifyStatement(statement, DOMAIN, { keys: { stmt: trusted }, nowS: nowS() });
      return "invalid" in r ? r.invalid : "ok";
    };
    // an ML-DSA-44 signature under a trusted EC key's kid, and an ES384 one under an AKP key's
    expect(check(statementBy(pq, "ML-DSA-44", []), ec.jwk)).toBe("statement_bad_signature");
    expect(check(statementBy(ec, "ES384", []), pq.jwk)).toBe("statement_bad_signature");
    // a header naming the other algorithm: its signature has the wrong length
    expect(check(statementBy(pq, "ES384", []), pq.jwk)).toBe("statement_malformed");
    expect(check(statementBy(ec, "ML-DSA-44", []), ec.jwk)).toBe("statement_malformed");
    // the app's JWT: an ML-DSA-44 key listed, an ES384 header under its thumbprint
    const statement = verified(statementBy(ec, "ES384", [pq.jwk]), ec.jwk);
    const forged = jws(pq, { alg: "ES384", kid: jwkThumbprint(pq.jwk) }, { iss: DOMAIN });
    expect(isSignedByStatementKey(forged, statement)).toBe(false);
  });

  it("ignores AKP keys that aren't ML-DSA-44, and EC keys that aren't ES384 P-384", () => {
    const ec = p384Key();
    const otherAlg = { ...mlDsaKey().jwk, alg: "ML-DSA-65" };
    const shortPub = { kty: "AKP", alg: "ML-DSA-44", pub: enc(new Uint8Array(1311)) };
    const es256Labeled = { ...p384Key().jwk, alg: "ES256" };
    const statement = verified(
      statementBy(ec, "ES384", [otherAlg, shortPub, es256Labeled]),
      ec.jwk,
    );
    expect(statement.jwks).toEqual([]);
    // a trusted statement key with the wrong alg is no key at all
    const r = verifyStatement(statementBy(ec, "ES384", []), DOMAIN, {
      keys: { stmt: { ...ec.jwk, alg: "ES256" } },
      nowS: nowS(),
    });
    expect(r).toEqual({ invalid: "statement_unknown_key" });
  });

  it("rejects a statement whose key's kid isn't its thumbprint, or has none", () => {
    const ec = p384Key();
    const app = p384Key();
    const pq = mlDsaKey();
    const check = (jwks: VerifyStatementJwk[]) => {
      const r = verifyStatement(statementBy(ec, "ES384", jwks, true), DOMAIN, {
        keys: { stmt: ec.jwk },
        nowS: nowS(),
      });
      return "invalid" in r ? r.invalid : r.statement.jwks.map((k) => k.kid);
    };
    expect(check([withKid(app.jwk), withKid(pq.jwk)])).toEqual([
      jwkThumbprint(app.jwk),
      jwkThumbprint(pq.jwk),
    ]);
    // another key's thumbprint, the app's own kid, none at all
    expect(check([withKid(app.jwk), { ...pq.jwk, kid: jwkThumbprint(app.jwk) }])).toBe(
      "statement_malformed",
    );
    expect(check([{ ...app.jwk, kid: "app-1" }])).toBe("statement_malformed");
    expect(check([app.jwk])).toBe("statement_malformed");
  });

  it("checks the app's JWT only with the key whose thumbprint its kid is", () => {
    const ec = p384Key();
    const a = p384Key();
    const b = p384Key();
    const pq = mlDsaKey();
    const statement = verified(statementBy(ec, "ES384", [a.jwk, b.jwk, pq.jwk]), ec.jwk);
    const byB = (kid?: string) =>
      isSignedByStatementKey(
        jws(b, { alg: "ES384", ...(kid !== undefined && { kid }) }, { iss: DOMAIN }),
        statement,
      );
    // b's thumbprint: verified
    expect(byB(jwkThumbprint(b.jwk))).toBe(true);
    // a's thumbprint names a: b's signature isn't tried under b
    expect(byB(jwkThumbprint(a.jwk))).toBe(false);
    // no kid, though b is listed
    expect(byB()).toBe(false);
    // the app's own kid for b, or b's thumbprint with another case: no listed key's thumbprint
    expect(byB("app-1")).toBe(false);
    expect(byB(jwkThumbprint(b.jwk)!.toUpperCase())).toBe(false);
    // the thumbprint of a key the statement doesn't list, signed by that key
    const c = p384Key();
    expect(
      isSignedByStatementKey(
        jws(c, { alg: "ES384", kid: jwkThumbprint(c.jwk) }, { iss: DOMAIN }),
        statement,
      ),
    ).toBe(false);
    // ML-DSA-44 alike: its thumbprint verifies, no kid or a custom kid doesn't
    const byPq = (kid?: string) =>
      isSignedByStatementKey(
        jws(pq, { alg: "ML-DSA-44", ...(kid !== undefined && { kid }) }, { iss: DOMAIN }),
        statement,
      );
    expect(byPq(jwkThumbprint(pq.jwk))).toBe(true);
    expect(byPq()).toBe(false);
    expect(byPq("pq-1")).toBe(false);
  });

  it("thumbprints an AKP key over alg, kty and pub (RFC 7638), with SHA-256", () => {
    const { pub } = FIXTURE.public_jwk;
    const canonical = `{"alg":"ML-DSA-44","kty":"AKP","pub":"${pub}"}`;
    expect(jwkThumbprint({ ...FIXTURE.public_jwk, kid: "ignored", use: "sig" })).toBe(
      createHash("sha256").update(canonical).digest("base64url"),
    );
    expect(jwkThumbprint({ kty: "OKP", crv: "Ed25519", x: "AA" })).toBeUndefined();
  });
});
