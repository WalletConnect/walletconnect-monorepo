import { createHash, createPublicKey, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { jwkThumbprint as sdkThumbprint } from "@walletconnect/utils";
import { run } from "../src/cli.js";
import {
  base58btc,
  canonicalJson,
  createAppSigner,
  didDocument,
  didDocumentHash,
  didDocumentKeys,
  didJsonUrl,
  generateAppSignatureKey,
  isP384PublicJwk,
  jwkThumbprint,
  publicJwkOf,
  txtRecordName,
  txtRecordValue,
} from "../src/index.js";

const ORG = "wc_domain_verification_organization_0123456789abcdef0123456789abcdef";
const PROJECT = "wc_domain_verification_project_0123456789abcdef0123456789abcdef";
const fixture = (name: string) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", name), "utf8");

describe("keys", () => {
  it("generates a P-384 key whose kid is its thumbprint, as the SDK computes it", () => {
    const key = generateAppSignatureKey();
    expect(isP384PublicJwk(key.publicJwk)).toBe(true);
    expect(key.publicJwk).not.toHaveProperty("d");
    expect(key.kid).toBe(sdkThumbprint(key.publicJwk));
    expect(key.kid).toBe(jwkThumbprint(key.publicJwk));
    expect(key.publicJwk.kid).toBe(key.kid);
  });

  it("gets the public JWK of a KeyObject or a JWK", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
    const a = publicJwkOf(privateKey, "x");
    const b = publicJwkOf(publicKey, "x");
    expect(a).toEqual(b);
    expect(publicJwkOf(createPublicKey({ key: a as any, format: "jwk" }))).toEqual({
      ...a,
      kid: undefined,
    } as any);
  });
});

describe("did.json and its _did TXT record", () => {
  const key = generateAppSignatureKey();

  it("reproduces the spec's test vector", () => {
    const expected = fixture("did.example.json");
    const vm = JSON.parse(expected).verificationMethod[0];
    expect(jwkThumbprint(vm.publicKeyJwk)).toBe("xEaWvcEI5G1vWtABCVLS6uD4LF7KZS17AKnr4fGixEw");
    const doc = didDocument({
      domain: "example.com",
      allowedOrganizations: ["wc_domain_verification_organization_example"],
      allowedProjects: [PROJECT],
      // A JWK's own kid isn't published: the fragment is the thumbprint.
      keys: [{ ...vm.publicKeyJwk, kid: "2026-12" }],
    });
    expect(doc).toBe(expected);
    expect(canonicalJson(JSON.parse(doc))).toBe(fixture("did.example.jcs"));
    expect(didDocumentHash(doc)).toBe("zQmVf666THcdD93CzA2jzFp3AY36Y24JuLdSY2fdxywEGr9");
    expect(txtRecordValue(doc)).toBe(
      "v=did1; did=did:web:example.com; h=zQmVf666THcdD93CzA2jzFp3AY36Y24JuLdSY2fdxywEGr9",
    );
    // h is over the JCS form: re-formatting or re-ordering the file doesn't change it.
    expect(txtRecordValue(JSON.stringify(JSON.parse(doc)))).toBe(txtRecordValue(doc));
    expect(txtRecordValue(fixture("did.example.jcs"))).toBe(txtRecordValue(doc));
  });

  it("encodes a sha2-256 multihash in base58btc", () => {
    const mh = Buffer.concat([
      Buffer.from([0x12, 0x20]),
      createHash("sha256").update("abc").digest(),
    ]);
    expect(base58btc(mh)).toBe("zQmatYkNGZnELf8cAGdyJpUca2PyY4szai3RHyyWofNY1pY");
    expect(base58btc(Uint8Array.from([0, 0, 1]))).toBe("z112");
  });

  it("canonicalizes per RFC 8785", () => {
    expect(canonicalJson({ b: [1, "é", null, true], a: { d: 1e21, c: "\u2028" } })).toBe(
      '{"a":{"c":"\u2028","d":1e+21},"b":[1,"é",null,true]}',
    );
  });

  it("publishes public keys only, in the organization service's shape", () => {
    const doc = didDocument({
      domain: "app.example.com",
      allowedOrganizations: [ORG],
      keys: [key.publicJwk, key.publicJwk],
    });
    expect(doc.endsWith("}\n")).toBe(true);
    const did = "did:web:app.example.com";
    const fragment = `${did}#${key.kid}`;
    expect(JSON.parse(doc)).toEqual({
      "@context": ["https://www.w3.org/ns/did/v1"],
      id: did,
      verificationMethod: [
        {
          id: fragment,
          type: "JsonWebKey",
          controller: did,
          publicKeyJwk: {
            kty: "EC",
            crv: "P-384",
            x: key.publicJwk.x,
            y: key.publicJwk.y,
            alg: "ES384",
            use: "sig",
          },
        },
      ],
      assertionMethod: [fragment],
      service: [
        {
          id: `${did}#walletconnect`,
          type: "WalletConnectVerify",
          serviceEndpoint: { allowed_organizations: [ORG] },
        },
      ],
    });
    expect(didDocumentKeys(doc)).toEqual([
      {
        kty: "EC",
        crv: "P-384",
        x: key.publicJwk.x,
        y: key.publicJwk.y,
        alg: "ES384",
        use: "sig",
        kid: key.kid,
      },
    ]);
    const base = { domain: "app.example.com", allowedOrganizations: [ORG] };
    expect(() => didDocument({ ...base, keys: [key.privateJwk] })).toThrow(/private/);
    expect(() =>
      didDocument({ ...base, allowedOrganizations: ["org_123"], keys: [key.publicJwk] }),
    ).toThrow(/verification ID/);
    expect(() => didDocument({ ...base, allowedOrganizations: [], keys: [] })).toThrow();
    expect(() => didDocument({ ...base, domain: "App.Example.com", keys: [] })).toThrow();
    expect(() =>
      didDocument({
        ...base,
        keys: Array.from({ length: 17 }, () => generateAppSignatureKey().publicJwk),
      }),
    ).toThrow(/16/);
    // An empty key list is how a domain removes every key.
    expect(JSON.parse(didDocument({ ...base, keys: [] })).assertionMethod).toEqual([]);
  });

  it("names where each goes", () => {
    expect(txtRecordName("app.example.com")).toBe("_did.app.example.com");
    expect(didJsonUrl("app.example.com")).toBe("https://app.example.com/.well-known/did.json");
    expect(() => txtRecordName("App.Example.com")).toThrow();
  });

  it("names a did:webvh DID only when the document lists it", () => {
    const doc = JSON.parse(fixture("did.example.json"));
    const webvh = "did:webvh:QmScid:example.com";
    expect(() => txtRecordValue(doc, { did: webvh })).toThrow(/alsoKnownAs/);
    doc.alsoKnownAs = [webvh];
    expect(txtRecordValue(doc, { did: webvh })).toBe(
      `v=did1; did=${webvh}; h=${didDocumentHash(doc)}`,
    );
    expect(() => txtRecordValue(doc, { did: "did:webvh:QmScid:other.com" })).toThrow();
  });

  it("reads App Signature keys from assertionMethod only, by reference or embedded", () => {
    const other = generateAppSignatureKey();
    const did = "did:web:app.example.com";
    const jwk = (k: typeof key) => ({
      kty: "EC",
      crv: "P-384",
      x: k.publicJwk.x,
      y: k.publicJwk.y,
    });
    const doc = {
      id: did,
      verificationMethod: [
        { id: "#auth", type: "JsonWebKey", controller: did, publicKeyJwk: jwk(other) },
        { id: `${did}#k1`, type: "JsonWebKey", controller: did, publicKeyJwk: jwk(key) },
      ],
      assertionMethod: [
        "#k1",
        { id: `${did}#k2`, type: "JsonWebKey", controller: did, publicKeyJwk: jwk(other) },
      ],
    };
    expect(didDocumentKeys(doc)).toEqual([
      { ...jwk(key), kid: "k1" },
      { ...jwk(other), kid: "k2" },
    ]);
    expect(() => didDocumentKeys({ ...doc, assertionMethod: ["#nope"] })).toThrow(/names no/);
  });
});

describe("the CLI", () => {
  it("makes a key, a document, its TXT record, and verifies a signature", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wc-app-sig-cli-"));
    const out: string[] = [];
    const write = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((s: string) => (out.push(s), true)) as any;
    try {
      expect(run(["keygen", "--out", dir])).toBe(0);
      const kid = /kid: (\S+)/.exec(out.join(""))![1];
      const docFile = join(dir, "did.json");
      expect(
        run([
          "document",
          "--org",
          ORG,
          "--out",
          docFile,
          "--domain",
          "app.example.com",
          join(dir, `${kid}.public.jwk.json`),
        ]),
      ).toBe(0);
      const doc = readFileSync(docFile, "utf8");
      const record = `_did.app.example.com. TXT "${txtRecordValue(doc)}"\n`;
      expect(out.join("")).toContain(record);
      expect(JSON.parse(doc).assertionMethod).toEqual([`did:web:app.example.com#${kid}`]);
      expect(() =>
        run([
          "document",
          "--domain",
          "app.example.com",
          "--org",
          ORG,
          join(dir, `${kid}.private.jwk.json`),
        ]),
      ).toThrow(/private/);
      expect(() => run(["document", "--org", ORG, join(dir, `${kid}.public.jwk.json`)])).toThrow(
        /--domain/,
      );
      out.length = 0;
      expect(run(["txt", docFile])).toBe(0);
      expect(out.join("")).toBe(record);
      // A did.json is also a key source: its keys, for another domain.
      out.length = 0;
      expect(run(["document", "--domain", "b.example.com", "--org", ORG, docFile])).toBe(0);
      expect(JSON.parse(out.join("")).assertionMethod).toEqual([`did:web:b.example.com#${kid}`]);

      const requestJson = `{"id":1,"jsonrpc":"2.0","method":"wc_sessionPing","params":{}}`;
      const reqFile = join(dir, "req.json");
      writeFileSync(reqFile, requestJson);
      const { appSignature } = await createAppSigner({
        domain: "app.example.com",
        key: JSON.parse(readFileSync(join(dir, `${kid}.private.jwk.json`), "utf8")),
        policy: () => true,
      }).sign({ requestJson, cnx: "3", user: {} });
      out.length = 0;
      const args = ["verify", appSignature, "--domain", "app.example.com", "--keys", docFile];
      expect(run([...args, "--request-json", reqFile, "--cnx", "3"])).toBe(0);
      expect(out.join("")).toMatch(/^valid: /);
      out.length = 0;
      expect(run([...args, "--cnx", "4"])).toBe(2);
      expect(out.join("")).toBe("invalid_app_signature: connection_mismatch\n");
    } finally {
      process.stdout.write = write;
    }
  });
});
