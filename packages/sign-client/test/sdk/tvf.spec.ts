import { expect, describe, it } from "vitest";
import { Engine } from "../../src/controllers/engine";

// extractTxHashesFromResult needs no client state, so a bare engine is enough
const engine = new Engine({ logger: { warn: () => undefined } } as any) as any;
const extract = (method: string, result: unknown, params: unknown = []) =>
  engine.extractTxHashesFromResult({ method, params }, result);

describe("TVF tx hash extraction", () => {
  it("reports the hash returned by a transaction method", () => {
    const hash = "0x" + "ab".repeat(32);
    expect(extract("eth_sendTransaction", hash)).to.eql([hash]);
  });

  it("reports the key of an object returned by a listed transaction method", () => {
    expect(extract("solana_signTransaction", { signature: "5Tz" })).to.eql(["5Tz"]);
    expect(extract("tron_signTransaction", { txID: "ab12" })).to.eql(["ab12"]);
    expect(extract("sendTransfer", { txid: "cd34" })).to.eql(["cd34"]);
  });

  it("reports the string returned by a signing method,", () => {
    const signature = "0x" + "cd".repeat(65);
    const methods = [
      "eth_sign",
      "eth_signTypedData",
      "eth_signTypedData_v3",
      "eth_signTypedData_v4",
    ];
    for (const method of methods) {
      expect(extract(method, signature), method).to.eql([signature]);
    }
  });

  it("never reports the result of a method that is not signing method", () => {
    expect(extract("eth_requestAccounts", ["0x" + "11".repeat(20)])).to.eql([]);
    expect(extract("eth_accounts", "0x" + "11".repeat(20))).to.eql([]);
    expect(extract("wallet_getCapabilities", "0x1")).to.eql([]);
  });
});
