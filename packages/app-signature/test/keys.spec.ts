import { execFileSync } from "node:child_process";
import { createPublicKey, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { jwkThumbprint as sdkThumbprint } from "@walletconnect/utils";
import { run } from "../src/cli.js";
import {
  createAppSigner,
  generateAppSignatureKey,
  isP384PublicJwk,
  jwkThumbprint,
  publicJwkOf,
  txtRecordName,
  txtRecordValue,
  wellKnownDocument,
  wellKnownUrl,
} from "../src/index.js";

const ORG = "wc_domain_verification_organization_0123456789abcdef0123456789abcdef";

describe("keys", () => {
  it("generates a P-384 key whose kid is its thumbprint, as the SDK computes it", () => {
    const key = generateAppSignatureKey();
    expect(isP384PublicJwk(key.publicJwk)).toBe(true);
    expect(key.publicJwk).not.toHaveProperty("d");
    expect(key.kid).toBe(sdkThumbprint(key.publicJwk));
    expect(key.kid).toBe(jwkThumbprint(key.publicJwk));
    expect(generateAppSignatureKey({ kid: "2026-12" }).publicJwk.kid).toBe("2026-12");
    expect(() => generateAppSignatureKey({ kid: "has space" })).toThrow();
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

describe("the well-known document and its TXT record", () => {
  const key = generateAppSignatureKey({ kid: "k1" });

  it("publishes public keys only, in the organization service's shape", () => {
    const doc = wellKnownDocument({
      allowedOrganizations: [ORG],
      allowedProjects: ["0123456789abcdef0123456789abcdef"],
      keys: [key.publicJwk],
    });
    expect(doc.endsWith("}\n")).toBe(true);
    expect(JSON.parse(doc)).toEqual({
      allowed_organizations: [ORG],
      allowed_projects: ["0123456789abcdef0123456789abcdef"],
      keys: [key.publicJwk],
    });
    expect(() =>
      wellKnownDocument({ allowedOrganizations: [ORG], keys: [key.privateJwk] }),
    ).toThrow(/private/);
    expect(() =>
      wellKnownDocument({ allowedOrganizations: ["org_123"], keys: [key.publicJwk] }),
    ).toThrow(/verification ID/);
    expect(() => wellKnownDocument({ allowedOrganizations: [], keys: [] })).toThrow();
    // An empty key list is how a domain removes every key.
    expect(JSON.parse(wellKnownDocument({ allowedOrganizations: [ORG], keys: [] })).keys).toEqual(
      [],
    );
    const other = generateAppSignatureKey({ kid: "k1" });
    expect(() =>
      wellKnownDocument({ allowedOrganizations: [ORG], keys: [key.publicJwk, other.publicJwk] }),
    ).toThrow(/more than one key/);
  });

  it("hashes the exact bytes, as the dashboard's openssl command does", () => {
    const doc = wellKnownDocument({ allowedOrganizations: [ORG], keys: [key.publicJwk] });
    const dir = mkdtempSync(join(tmpdir(), "wc-app-sig-"));
    const file = join(dir, "wc-domain-verify.json");
    writeFileSync(file, doc);
    // The dashboard's txtValueCommand
    const openssl = execFileSync("sh", [
      "-c",
      `printf 'sha256=%s\\n' "$(openssl dgst -sha256 -binary ${file} | openssl base64 -A | tr '+/' '-_' | tr -d '=')"`,
    ])
      .toString()
      .trim();
    expect(txtRecordValue(doc)).toBe(openssl);
    expect(txtRecordValue(readFileSync(file))).toBe(openssl);
    expect(txtRecordValue(`${doc} `)).not.toBe(openssl);
    expect(txtRecordName("app.example.com")).toBe("_wc_domain_verify.app.example.com");
    expect(wellKnownUrl("app.example.com")).toBe(
      "https://app.example.com/.well-known/wc-domain-verify.json",
    );
    expect(() => txtRecordName("App.Example.com")).toThrow();
  });
});

describe("the CLI", () => {
  it("makes a key, a document, its TXT record, and verifies a signature", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wc-app-sig-cli-"));
    const out: string[] = [];
    const write = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((s: string) => (out.push(s), true)) as any;
    try {
      expect(run(["keygen", "--kid", "k1", "--out", dir])).toBe(0);
      const docFile = join(dir, "wc-domain-verify.json");
      expect(
        run([
          "document",
          "--org",
          ORG,
          "--out",
          docFile,
          "--domain",
          "app.example.com",
          join(dir, "k1.public.jwk.json"),
        ]),
      ).toBe(0);
      expect(() => run(["document", "--org", ORG, join(dir, "k1.private.jwk.json")])).toThrow(
        /private/,
      );
      const doc = readFileSync(docFile, "utf8");
      expect(out.join("")).toContain(txtRecordValue(doc));
      out.length = 0;
      expect(run(["txt", docFile, "--domain", "app.example.com"])).toBe(0);
      expect(out.join("")).toBe(
        `_wc_domain_verify.app.example.com. TXT "${txtRecordValue(doc)}"\n`,
      );

      const requestJson = `{"id":1,"jsonrpc":"2.0","method":"wc_sessionPing","params":{}}`;
      const reqFile = join(dir, "req.json");
      writeFileSync(reqFile, requestJson);
      const { appSignature } = await createAppSigner({
        domain: "app.example.com",
        key: JSON.parse(readFileSync(join(dir, "k1.private.jwk.json"), "utf8")),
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
