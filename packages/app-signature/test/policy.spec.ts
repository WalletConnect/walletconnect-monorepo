import { describe, expect, it } from "vitest";
import {
  basicPolicy,
  evmTransactionRule,
  personalSignRule,
  typedDataRule,
  type SigningContext,
} from "../src/index.js";

const ME = "0x1111111111111111111111111111111111111111";
const VAULT = "0x4e1b050000000000000000000000000000000001";
const EVE = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";

const word = (hex: string) => hex.replace(/^0x/, "").toLowerCase().padStart(64, "0");
const erc20 = (selector: string, to: string, amount: bigint) =>
  `${selector}${word(to)}${word(amount.toString(16))}`;

const ctx = (over: Partial<SigningContext>): SigningContext => ({
  kind: "request",
  message: {},
  protocol: "v3",
  domain: "app.example.com",
  user: {},
  ...over,
});

describe("basicPolicy", () => {
  const policy = basicPolicy({
    methods: {
      personal_sign: true,
      eth_sendTransaction: evmTransactionRule({ contracts: [VAULT] }),
    },
    chains: ["eip155:1"],
  });
  it("signs connections, pings, extends and responses by default", () => {
    expect(policy(ctx({ kind: "connect", method: "wc_sessionCreate" }))).toBe(true);
    expect(policy(ctx({ kind: "session", method: "wc_sessionPing" }))).toBe(true);
    expect(policy(ctx({ kind: "session", method: "wc_sessionExtend" }))).toBe(true);
    expect(policy(ctx({ kind: "response" }))).toBe(true);
    expect(policy(ctx({ kind: "session", method: "wc_sessionUpdate" }))).toMatch(/doesn't send/);
    const strict = basicPolicy({
      methods: {},
      connect: false,
      responses: false,
      sessionMethods: [],
    });
    expect(strict(ctx({ kind: "connect" }))).toMatch(/connection/);
    expect(strict(ctx({ kind: "response" }))).toMatch(/responses/);
  });
  it("signs only the listed methods, on the listed chains", () => {
    const req = (walletMethod: string, walletParams: unknown, chainId = "eip155:1") =>
      policy(ctx({ method: "wc_sessionRequest", walletMethod, walletParams, chainId }));
    expect(req("personal_sign", ["0x68", ME])).toBe(true);
    expect(req("eth_sign", [ME, "0x68"])).toMatch(/isn't one of the methods/);
    // not tricked by the prototype
    expect(req("toString", [])).toMatch(/isn't one of the methods/);
    expect(req("personal_sign", ["0x68", ME], "eip155:56")).toMatch(/chain eip155:56/);
    expect(req("eth_sendTransaction", [{ from: ME, to: EVE, value: "0x1" }])).toMatch(
      /neither the account itself/,
    );
  });
});

describe("evmTransactionRule: the signs-anything pitfall", () => {
  const rule = evmTransactionRule({
    contracts: [VAULT],
    maxValue: 10n ** 18n,
    maxTokenAmount: { [USDC]: 1000n * 10n ** 6n },
  }) as (p: unknown) => unknown;
  const tx = (t: object) => rule([{ from: ME, ...t }]);

  it("signs calls to the app's contracts and value to the account itself", () => {
    expect(tx({ to: VAULT, data: "0xdeadbeef", value: "0x10" })).toBe(true);
    expect(tx({ to: ME, value: "0x10" })).toBe(true);
    expect(tx({ to: USDC, data: erc20("0xa9059cbb", ME, 5n) })).toBe(true);
    expect(tx({ to: USDC, data: erc20("0x095ea7b3", VAULT, 5n) })).toBe(true);
  });
  it("refuses draining the user: ETH, tokens or approvals to anyone else", () => {
    expect(tx({ to: EVE, value: "0xde0b6b3a7640000" })).toMatch(/ETH recipient/);
    expect(tx({ to: USDC, data: erc20("0xa9059cbb", EVE, 5n) })).toMatch(/token recipient/);
    expect(tx({ to: USDC, data: erc20("0x095ea7b3", EVE, 2n ** 256n - 1n) })).toMatch(
      /token spender/,
    );
    // setApprovalForAll(EVE, true), or anything else unknown
    expect(tx({ to: USDC, data: `0xa22cb465${word(EVE)}${word("1")}` })).toMatch(/data this app/);
    expect(tx({ data: "0x6080" })).toMatch(/contract deployment/);
    expect(tx({ to: ME, data: "0x", input: erc20("0xa9059cbb", EVE, 1n) })).toMatch(/differ/);
  });
  it("enforces value and token limits", () => {
    expect(tx({ to: VAULT, value: (10n ** 18n + 1n).toString() })).toMatch(/more than/);
    expect(tx({ to: USDC, data: erc20("0xa9059cbb", ME, 1001n * 10n ** 6n) })).toMatch(/more than/);
    expect(tx({ to: ME, value: "lots" })).toMatch(/isn't a number/);
  });
});

describe("typedDataRule", () => {
  const rule = typedDataRule({
    primaryTypes: ["Permit", "Order"],
    verifyingContracts: [USDC, VAULT],
    recipients: [VAULT],
  }) as (p: unknown) => unknown;
  const typed = (primaryType: string, message: object, verifyingContract = USDC) =>
    rule([ME, JSON.stringify({ primaryType, domain: { verifyingContract }, message })]);
  it("signs a permit to the app's vault, refuses one to anyone else", () => {
    expect(typed("Permit", { owner: ME, spender: VAULT, value: "1" })).toBe(true);
    expect(typed("Permit", { owner: ME, spender: EVE, value: "1" })).toMatch(/spender/);
    expect(typed("Mail", {})).toMatch(/doesn't ask to sign Mail/);
    expect(typed("Order", {}, EVE)).toMatch(/not one of this app's/);
  });
});

describe("personalSignRule", () => {
  const rule = personalSignRule((m) => m.startsWith("Sign in to Example") || "not a sign-in") as (
    p: unknown,
  ) => unknown;
  it("reads hex messages as UTF-8", () => {
    const hex = `0x${Buffer.from("Sign in to Example: nonce 1").toString("hex")}`;
    expect(rule([hex, ME])).toBe(true);
    expect(rule(["0x68656c6c6f", ME])).toBe("not a sign-in");
  });
});
