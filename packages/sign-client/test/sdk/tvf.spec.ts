import { expect, describe, it } from "vitest";
import { Engine } from "../../src/controllers/engine";

// extractTxHashesFromResult needs no client state, so a bare engine is enough
const engine = new Engine({ logger: { warn: () => undefined } } as any) as any;
const extract = (method: string, result: unknown, params: unknown = []) =>
  engine.extractTxHashesFromResult({ method, params }, result);

const ACCOUNT = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";
const NONCE = "0x" + "ab".repeat(32);

// the example of the EIP-712 specification, with its published digest
const typedData = {
  types: {
    EIP712Domain: [
      { name: "name", type: "string" },
      { name: "version", type: "string" },
      { name: "chainId", type: "uint256" },
      { name: "verifyingContract", type: "address" },
    ],
    Person: [
      { name: "name", type: "string" },
      { name: "wallet", type: "address" },
    ],
    Mail: [
      { name: "from", type: "Person" },
      { name: "to", type: "Person" },
      { name: "contents", type: "string" },
    ],
  },
  primaryType: "Mail",
  domain: {
    name: "Ether Mail",
    version: "1",
    chainId: 1,
    verifyingContract: "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC",
  },
  message: {
    from: { name: "Cow", wallet: ACCOUNT },
    to: { name: "Bob", wallet: "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB" },
    contents: "Hello, Bob!",
  },
};
const TYPED_DATA_DIGEST = "0xbe609aee343fb3c4b28e1df9e632fca64fcfaede20f02e86244efddf30957bd2";
const SIGNATURE = "0x" + "cd".repeat(65);
const authorization = {
  ...typedData,
  types: {
    EIP712Domain: typedData.types.EIP712Domain,
    TransferWithAuthorization: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" },
      { name: "nonce", type: "bytes32" },
    ],
  },
  primaryType: "TransferWithAuthorization",
  message: {
    from: ACCOUNT,
    to: "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB",
    value: "1000000",
    validAfter: "0",
    validBefore: "1893456000",
    nonce: NONCE,
  },
};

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

  it("never reports the signature of typed data as a tx hash", () => {
    const params = [ACCOUNT, JSON.stringify(typedData)];
    expect(extract("eth_signTypedData_v4", SIGNATURE, params)).to.eql([]);
    expect(extract("eth_signTypedData_v4", SIGNATURE)).to.eql([]);
  });

  it("never reports the result of a method outside TVF_METHODS", () => {
    for (const method of ["eth_sign", "personal_sign", "eth_signTypedData_v3", "bch_signMessage"]) {
      expect(extract(method, SIGNATURE), method).to.eql([]);
    }
    expect(extract("eth_signTransaction", "0x02f8")).to.eql([]);
    expect(extract("eth_requestAccounts", ["0x" + "11".repeat(20)])).to.eql([]);
    expect(extract("eth_accounts", "0x" + "11".repeat(20))).to.eql([]);
  });
});

describe("TVF params of typed data", () => {
  const tvfParams = (method: string, params: unknown, result?: unknown) =>
    engine.getTVFParams(1, { chainId: "eip155:1", request: { method, params } }, result);

  it("reports the digest and the verifying contract, with no tx hash", () => {
    const methods = ["eth_signTypedData_v4", "eth_signTypedData_v3"];
    for (const method of methods) {
      const tvf = tvfParams(method, [ACCOUNT, JSON.stringify(typedData)], SIGNATURE);
      expect(tvf.txHashes, method).to.eql([]);
      expect(tvf.digests, method).to.eql([TYPED_DATA_DIGEST]);
      expect(tvf.contractAddresses, method).to.eql([typedData.domain.verifyingContract]);
      expect(tvf, method).to.not.have.property("authorizationNonces");
      expect(JSON.stringify(tvf), method).to.not.include(SIGNATURE);
    }
  });

  it("reports the nonce of an ERC-3009 authorization in its own field", () => {
    const tvf = tvfParams("eth_signTypedData_v4", [ACCOUNT, authorization], SIGNATURE);
    expect(tvf.txHashes).to.eql([]);
    expect(tvf.digests.length).to.eql(1);
    expect(tvf.digests[0]).to.match(/^0x[0-9a-f]{64}$/);
    expect(tvf.authorizationNonces).to.eql([NONCE]);
  });

  it("does not report a verifying contract on another chain than the request", () => {
    const tvf = engine.getTVFParams(
      1,
      {
        chainId: "eip155:42161",
        request: { method: "eth_signTypedData_v4", params: [ACCOUNT, typedData] },
      },
      SIGNATURE,
    );
    expect(tvf.contractAddresses).to.eql([]);
    expect(tvf.digests).to.eql([TYPED_DATA_DIGEST]);
  });

  it("reports no digest for the request, before the wallet has signed", () => {
    const tvf = tvfParams("eth_signTypedData_v4", [ACCOUNT, JSON.stringify(typedData)]);
    expect(tvf).to.not.have.property("digests");
    expect(tvf.contractAddresses).to.eql([typedData.domain.verifyingContract]);
  });

  it("reports no digest without EIP-712 typed data", () => {
    const legacy = [[{ type: "string", name: "message", value: "hi" }], ACCOUNT];
    const tvf = tvfParams("eth_signTypedData", legacy, SIGNATURE);
    expect(tvf.txHashes).to.eql([]);
    expect(tvf).to.not.have.property("digests");
    expect(tvf.contractAddresses).to.eql([]);
  });

  it("reports no digest for other methods", () => {
    const hash = "0x" + "ab".repeat(32);
    const tx = [{ from: ACCOUNT, to: ACCOUNT, data: "0x" }];
    const tvf = tvfParams("eth_sendTransaction", tx, hash);
    expect(tvf.txHashes).to.eql([hash]);
    expect(tvf).to.not.have.property("digests");
  });
});

describe("TVF params of a response", () => {
  it("are not published again with the next response", async () => {
    const published: any[] = [];
    const hash = "0x" + "ab".repeat(32);
    const request = {
      method: "wc_sessionRequest",
      params: {
        chainId: "eip155:1",
        request: { method: "eth_sendTransaction", params: [{ from: ACCOUNT, to: ACCOUNT }] },
      },
    };
    const client = {
      logger: { warn: () => undefined, error: () => undefined },
      core: {
        crypto: { encode: () => Promise.resolve("message") },
        history: { get: () => Promise.resolve({ request }), resolve: () => Promise.resolve() },
        relayer: {
          publish: (_topic: string, _message: string, opts: any) => {
            published.push(opts);
            return Promise.resolve();
          },
        },
      },
    };
    const responder = new Engine(client as any) as any;

    await responder.sendResult({ id: 1, topic: "topic", result: hash });
    await responder.sendError({ id: 2, topic: "topic", error: { code: 5000, message: "no" } });

    expect(published[0].tvf.txHashes).to.eql([hash]);
    expect(published[0].tvf.correlationId).to.eql(1);
    expect(published[1]).to.not.have.property("tvf");
  });
});
