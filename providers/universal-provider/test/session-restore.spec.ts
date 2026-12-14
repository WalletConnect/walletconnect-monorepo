import { formatJsonRpcResult } from "@walletconnect/jsonrpc-utils";
import { SignClient } from "@walletconnect/sign-client";
import { SessionTypes } from "@walletconnect/types";
import { expect, it, vi } from "vitest";

import { RELAYER_EVENTS } from "../../../packages/core/src/constants/index.js";
import UniversalProvider from "../src/index.js";

it("routes only approved signing requests after restoring a session without provider caches", async () => {
  const sessionWriter = new SignClient({
    customStoragePrefix: "provider-session-restore",
    storageOptions: { database: ":memory:" },
    telemetryEnabled: false,
    logger: "silent",
  });
  const { core } = sessionWriter;
  // Keep the real SignClient validation and codec; replace only the network boundary.
  vi.spyOn(core.relayer, "init").mockImplementation(() => core.relayer.messages.init());
  vi.spyOn(core.relayer, "confirmOnlineStateOrThrow").mockResolvedValue(undefined);
  vi.spyOn(core.verify, "register").mockResolvedValue(undefined);

  try {
    await core.start();
    await sessionWriter.session.init();
    const primary = "eip155:42161";
    const secondary = "eip155:10";
    const account = "0x0000000000000000000000000000000000000123";
    const topic = await core.crypto.setSymKey("11".repeat(32));
    const metadata = { name: "Fixture", description: "", url: "http://localhost", icons: [] };

    // This is the state left when SignClient persists the approval but connect() never
    // finishes in UniversalProvider. Do not populate either UniversalProvider cache.
    const session: SessionTypes.Struct = {
      topic,
      pairingTopic: "22".repeat(32),
      expiry: Math.floor(Date.now() / 1000) + 3600,
      acknowledged: true,
      controller: "33".repeat(32),
      relay: { protocol: "irn" },
      transportType: "relay",
      namespaces: {
        [primary]: { accounts: [`${primary}:${account}`], methods: ["personal_sign"], events: [] },
        [secondary]: { accounts: [`${secondary}:${account}`], methods: ["eth_sign"], events: [] },
      },
      requiredNamespaces: {},
      optionalNamespaces: {},
      self: { publicKey: "44".repeat(32), metadata },
      peer: { publicKey: "33".repeat(32), metadata },
    };
    await sessionWriter.session.set(topic, session);
    const restoredClient = await SignClient.init({ core, logger: "silent" });

    const dapp = await UniversalProvider.init({
      client: restoredClient,
      logger: "silent",
      disableProviderPing: true,
    });
    const request = { method: "personal_sign", params: ["0x74657374", account] };
    const walletResponse = "synthetic-wallet-response";
    const publishes = vi
      .spyOn(core.relayer, "publish")
      .mockImplementation(async (topic, message) => {
        const payload = await core.crypto.decode(topic, message);
        expect(payload).toMatchObject({
          method: "wc_sessionRequest",
          params: { chainId: primary, request },
        });
        const response = await core.crypto.encode(
          topic,
          formatJsonRpcResult(payload.id, walletResponse),
        );
        core.relayer.events.emit(RELAYER_EVENTS.message, { topic, message: response });
      });

    expect(await dapp.request({ method: "eth_accounts" }, primary)).toEqual([account]);
    await expect(dapp.request(request, primary)).resolves.toBe(walletResponse);
    expect(publishes).toHaveBeenCalledTimes(1);

    await expect(
      dapp.request({ method: "wallet_getCallsStatus", params: ["unknown-batch"] }, primary),
    ).rejects.toThrow("not approved");
    await expect(dapp.request(request, secondary)).rejects.toThrow(
      "request() method: personal_sign",
    );
    expect(publishes).toHaveBeenCalledTimes(1);
  } finally {
    core.heartbeat.stop();
    vi.restoreAllMocks();
  }
}, 10_000);
