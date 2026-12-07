import { createPrivateKey, type KeyObject } from "node:crypto";
import { p384 } from "@noble/curves/p384";

/**
 * The Relay's App Signature test vectors (rs-relay `src/app_signature/tests.rs`): its domain,
 * payload, connection, bindingPub and clock, and its keys, P-384 scalars of 48 equal bytes.
 */
export const RELAY = {
  NOW: 1_800_000_000,
  DOMAIN: "app.example.com",
  PAYLOAD: `{"id":1,"jsonrpc":"2.0","method":"wc_sessionRequest"}`,
  CONNECTION: "17345613480923456789",
  BINDING_PUB: "AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI",
} as const;

const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64url");

/** The Relay tests' `signing_key(seed)`: the scalar `[seed; 48]`, as a JWK and a KeyObject. */
export function relayKey(seed: number, kid?: string) {
  const d = new Uint8Array(48).fill(seed);
  const point = p384.getPublicKey(d, false);
  const publicJwk = {
    kty: "EC" as const,
    crv: "P-384" as const,
    x: b64u(point.slice(1, 49)),
    y: b64u(point.slice(49)),
    ...(kid !== undefined && { kid }),
  };
  const privateJwk = { ...publicJwk, d: b64u(d) };
  const keyObject: KeyObject = createPrivateKey({ key: privateJwk, format: "jwk" });
  return { d, publicJwk, privateJwk, keyObject };
}

/**
 * A JWT signed as the Relay's tests sign one (`sign` in tests.rs): `serde_json` of the header and
 * claims, base64url, and a deterministic (RFC 6979) ES384 signature, as RustCrypto's p384 makes.
 */
export function relayStyleJwt(seed: number, header: object, claims: object): string {
  const input = `${b64u(Buffer.from(JSON.stringify(header)))}.${b64u(Buffer.from(JSON.stringify(claims)))}`;
  const sig = p384.sign(Buffer.from(input), new Uint8Array(48).fill(seed), {
    prehash: true,
    lowS: false,
  });
  return `${input}.${b64u(sig.toCompactRawBytes())}`;
}
