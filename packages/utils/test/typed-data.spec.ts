import { describe, expect, it, vi } from "vitest";
import { getTypedDataIdentifiers, getTypedDataTvfParams } from "../src";

const ADDRESS = "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826";

// the example of the EIP-712 specification, with its published digest
const mail = {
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
    from: { name: "Cow", wallet: "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826" },
    to: { name: "Bob", wallet: "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB" },
    contents: "Hello, Bob!",
  },
};
const MAIL_DIGEST = "0xbe609aee343fb3c4b28e1df9e632fca64fcfaede20f02e86244efddf30957bd2";

const NONCE = "0x" + "ab".repeat(32);
const authorization = (primaryType: string) => ({
  types: {
    EIP712Domain: mail.types.EIP712Domain,
    [primaryType]: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" },
      { name: "nonce", type: "bytes32" },
    ],
  },
  primaryType,
  domain: {
    name: "USD Coin",
    version: "2",
    chainId: 1,
    verifyingContract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  },
  message: {
    from: ADDRESS,
    to: "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB",
    value: "1000000",
    validAfter: "0",
    validBefore: "1893456000",
    nonce: NONCE,
  },
});

const MAIL_CONTRACT = mail.domain.verifyingContract;
const mailIdentifiers = { digest: MAIL_DIGEST, verifyingContract: MAIL_CONTRACT, chainId: "1" };

describe("getTypedDataIdentifiers", () => {
  it("returns the EIP-712 digest of typed data sent as a JSON string", () => {
    expect(getTypedDataIdentifiers([ADDRESS, JSON.stringify(mail)])).to.eql(mailIdentifiers);
  });

  it("returns the EIP-712 digest of typed data sent as an object", () => {
    expect(getTypedDataIdentifiers([ADDRESS, mail])).to.eql(mailIdentifiers);
  });

  it("finds the typed data when the params are in the other order", () => {
    expect(getTypedDataIdentifiers([JSON.stringify(mail), ADDRESS])).to.eql(mailIdentifiers);
  });

  it("returns the same digest when the domain type is not declared", () => {
    const { EIP712Domain, ...types } = mail.types;
    expect(EIP712Domain).to.exist;
    expect(getTypedDataIdentifiers([ADDRESS, { ...mail, types }])).to.eql(mailIdentifiers);
  });

  it("skips the digest when it is not asked for", () => {
    expect(getTypedDataIdentifiers([ADDRESS, mail], false)).to.eql({
      verifyingContract: MAIL_CONTRACT,
      chainId: "1",
    });
  });

  it("does not log typed data it cannot read", () => {
    const warn = vi.spyOn(console, "warn");
    expect(getTypedDataIdentifiers([ADDRESS, "{not json"])).to.eql(undefined);
    expect(getTypedDataIdentifiers([ADDRESS, { ...mail, primaryType: "Missing" }])).to.eql({
      verifyingContract: MAIL_CONTRACT,
      chainId: "1",
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("omits a verifying contract that is not an address", () => {
    const { verifyingContract, ...domain } = mail.domain;
    expect(verifyingContract).to.exist;
    const types = { ...mail.types, EIP712Domain: mail.types.EIP712Domain.slice(0, 3) };
    const identifiers = getTypedDataIdentifiers([ADDRESS, { ...mail, types, domain }]);
    expect(identifiers?.digest).to.match(/^0x[0-9a-f]{64}$/);
    expect(identifiers).to.not.have.property("verifyingContract");
  });

  it("keeps the nonce and the verifying contract of typed data it cannot hash", () => {
    const transfer = authorization("TransferWithAuthorization");
    const unhashable = { ...transfer, message: { ...transfer.message, value: "not a number" } };
    expect(getTypedDataIdentifiers([ADDRESS, unhashable])).to.eql({
      authorizationNonce: NONCE,
      verifyingContract: transfer.domain.verifyingContract,
      chainId: "1",
    });
  });

  it("ignores a nonce or a verifying contract that is not a string", () => {
    const transfer = authorization("TransferWithAuthorization");
    const nested = {
      ...transfer,
      domain: { ...transfer.domain, verifyingContract: [transfer.domain.verifyingContract] },
      message: { ...transfer.message, nonce: [NONCE] },
    };
    expect(getTypedDataIdentifiers([ADDRESS, nested], false)).to.eql({ chainId: "1" });
    expect(getTypedDataIdentifiers([ADDRESS, nested])).to.eql({ chainId: "1" });
  });

  it("adds the nonce of an ERC-3009 authorization", () => {
    // digest computed independently with ethers' TypedDataEncoder
    expect(
      getTypedDataIdentifiers([
        ADDRESS,
        JSON.stringify(authorization("TransferWithAuthorization")),
      ]),
    ).to.eql({
      digest: "0x0b779b1ac81b7b59a7eed423f19822e0a6cf7a8bb4944728c5183c01a10c1cdc",
      authorizationNonce: NONCE,
      verifyingContract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      chainId: "1",
    });

    const receive = getTypedDataIdentifiers([ADDRESS, authorization("ReceiveWithAuthorization")]);
    expect(receive?.authorizationNonce).to.eql(NONCE);
  });

  it("does not add the nonce of other typed data", () => {
    const permit = getTypedDataIdentifiers([ADDRESS, authorization("Permit")]);
    expect(permit?.digest).to.match(/^0x[0-9a-f]{64}$/);
    expect(permit).to.not.have.property("authorizationNonce");
  });

  it("returns nothing when the request carries no EIP-712 typed data", () => {
    const legacy = [[{ type: "string", name: "message", value: "hi" }], ADDRESS];
    expect(getTypedDataIdentifiers([ADDRESS, "0xdeadbeef"])).to.eql(undefined);
    expect(getTypedDataIdentifiers(legacy)).to.eql(undefined);
    expect(getTypedDataIdentifiers([ADDRESS, "{not json"])).to.eql(undefined);
    expect(getTypedDataIdentifiers(undefined)).to.eql(undefined);
  });
});

describe("getTypedDataTvfParams", () => {
  const SIGNATURE_METHOD = "eth_signTypedData_v4";
  const tvfParams = (typedData: unknown, chainId = "eip155:1", signed = true) =>
    getTypedDataTvfParams(
      { method: SIGNATURE_METHOD, params: [ADDRESS, typedData] },
      chainId,
      signed,
    );

  it("returns the digest and the verifying contract of signed typed data", () => {
    expect(tvfParams(mail)).to.eql({ contractAddresses: [MAIL_CONTRACT], digests: [MAIL_DIGEST] });
  });

  it("returns the nonce of a signed ERC-3009 authorization in its own field", () => {
    const tvf = tvfParams(authorization("TransferWithAuthorization"));
    expect(tvf.digests?.length).to.eql(1);
    expect(tvf.authorizationNonces).to.eql([NONCE]);
  });

  it("returns only the verifying contract before the wallet has signed", () => {
    expect(tvfParams(mail, "eip155:1", false)).to.eql({ contractAddresses: [MAIL_CONTRACT] });
  });

  it("reads the chain of the typed data in any number format", () => {
    for (const chainId of [1, "1", "0x1"]) {
      const tvf = tvfParams({ ...mail, domain: { ...mail.domain, chainId } });
      expect(tvf.contractAddresses, String(chainId)).to.eql([MAIL_CONTRACT]);
    }
  });

  it("leaves out a verifying contract on another chain than the request", () => {
    expect(tvfParams(mail, "eip155:42161")).to.eql({ digests: [MAIL_DIGEST] });
  });

  it("leaves out the zero address", () => {
    const domain = {
      ...mail.domain,
      verifyingContract: "0x0000000000000000000000000000000000000000",
    };
    const tvf = tvfParams({ ...mail, domain });
    expect(tvf).to.not.have.property("contractAddresses");
    expect(tvf.digests?.length).to.eql(1);
  });

  it("matches any signTypedData method and no other", () => {
    const params = [ADDRESS, mail];
    for (const method of ["eth_signTypedData_v3", "eth_signTypedData"]) {
      const tvf = getTypedDataTvfParams({ method, params }, "eip155:1", true);
      expect(tvf.digests, method).to.eql([MAIL_DIGEST]);
    }
    for (const method of ["personal_sign", "eth_sendTransaction"]) {
      expect(getTypedDataTvfParams({ method, params }, "eip155:1", true), method).to.eql({});
    }
  });

  it("returns nothing without EIP-712 typed data", () => {
    const legacy = [[{ type: "string", name: "message", value: "hi" }], ADDRESS];
    const request = { method: SIGNATURE_METHOD, params: legacy };
    expect(getTypedDataTvfParams(request, "eip155:1", true)).to.eql({});
  });
});
