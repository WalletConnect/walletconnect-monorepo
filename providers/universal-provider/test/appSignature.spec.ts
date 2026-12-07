import { describe, expect, it, vi, afterEach } from "vitest";
import { SignClient } from "@walletconnect/sign-client";

import UniversalProvider from "../src/index.js";

describe("UniversalProvider appSignature", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("passes appSignature to SignClient.init", async () => {
    const appSignature = {
      callback: async () => ({ appSignature: "jwt" }),
    };
    const stop = new Error("stop after SignClient.init");
    const init = vi.spyOn(SignClient, "init").mockRejectedValue(stop);

    await expect(UniversalProvider.init({ projectId: "test", appSignature })).rejects.toBe(stop);

    expect(init).toHaveBeenCalledTimes(1);
    expect(init.mock.calls[0][0]?.appSignature).toBe(appSignature);
  });

  it("passes tagCheck to SignClient.init", async () => {
    const stop = new Error("stop after SignClient.init");
    const init = vi.spyOn(SignClient, "init").mockRejectedValue(stop);

    await expect(UniversalProvider.init({ projectId: "test", tagCheck: "enforce" })).rejects.toBe(
      stop,
    );

    expect(init.mock.calls[0][0]?.tagCheck).toBe("enforce");
  });
});
