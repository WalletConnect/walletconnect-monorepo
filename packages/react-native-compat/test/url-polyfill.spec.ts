import { describe, expect, it, vi } from "vitest";
import { URL, URLSearchParams } from "react-native-url-polyfill";

vi.mock("react-native", () => ({
  NativeModules: {},
  Platform: { OS: "ios", Version: "17" },
}));

describe("react-native-url-polyfill", () => {
  it("stores a mixed-case host in lowercase", () => {
    const url = new URL("https://ExAmple.com/Path");
    expect(url.hostname).toBe("example.com");
    expect(url.href).toBe("https://example.com/Path");
  });

  it("parses a pairing query string", () => {
    const params = new URLSearchParams(
      "?relay-protocol=irn&symKey=abc&expiryTimestamp=1&methods=eth_sendTransaction,personal_sign",
    );
    expect(params.get("relay-protocol")).toBe("irn");
    expect(params.get("symKey")).toBe("abc");
    expect(params.get("expiryTimestamp")).toBe("1");
    expect(params.get("methods")).toBe("eth_sendTransaction,personal_sign");
    expect([...params.entries()]).toEqual([
      ["relay-protocol", "irn"],
      ["symKey", "abc"],
      ["expiryTimestamp", "1"],
      ["methods", "eth_sendTransaction,personal_sign"],
    ]);
  });
});
