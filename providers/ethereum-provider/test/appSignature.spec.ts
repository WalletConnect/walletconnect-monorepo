import { describe, expect, it, vi, afterEach } from "vitest";
import { UniversalProvider } from "@walletconnect/universal-provider";

import { EthereumProvider } from "../src/index.js";

describe("EthereumProvider appSignature", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("passes appSignature to UniversalProvider.init", async () => {
    const appSignature = {
      callback: async () => ({ appSignature: "jwt" }),
    };
    const stop = new Error("stop after UniversalProvider.init");
    const init = vi.spyOn(UniversalProvider, "init").mockRejectedValue(stop);

    await expect(
      EthereumProvider.init({
        projectId: "test",
        optionalChains: [1],
        showQrModal: false,
        appSignature,
      }),
    ).rejects.toBe(stop);

    expect(init).toHaveBeenCalledTimes(1);
    expect(init.mock.calls[0][0]?.appSignature).toBe(appSignature);
  });

  it("passes tagCheck to UniversalProvider.init", async () => {
    const stop = new Error("stop after UniversalProvider.init");
    const init = vi.spyOn(UniversalProvider, "init").mockRejectedValue(stop);

    await expect(
      EthereumProvider.init({
        projectId: "test",
        optionalChains: [1],
        showQrModal: false,
        tagCheck: "off",
      }),
    ).rejects.toBe(stop);

    expect(init.mock.calls[0][0]?.tagCheck).toBe("off");
  });
});
