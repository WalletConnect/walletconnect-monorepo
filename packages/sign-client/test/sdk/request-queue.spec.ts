import { describe, expect, it } from "vitest";
import { PendingRequestTypes } from "@walletconnect/types";
import { SignClient } from "../../src/index.js";

const QUEUE_DELAY_MS = 50;
const SLOW_WRITE_MS = 6 * QUEUE_DELAY_MS;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("Session request queue", () => {
  it("emits a request that arrives while the answered one is still being deleted", async () => {
    // #given - a storage whose writes can be slower than the queue delay
    const items = new Map<string, unknown>();
    let writeMs = 0;
    const storage = {
      getKeys: () => Promise.resolve([...items.keys()]),
      getEntries: <T>() => Promise.resolve([...items.entries()] as [string, T][]),
      getItem: <T>(key: string) => Promise.resolve(items.get(key) as T | undefined),
      setItem: async (key: string, value: unknown) => {
        if (writeMs) await sleep(writeMs);
        items.set(key, value);
      },
      removeItem: (key: string) => {
        items.delete(key);
        return Promise.resolve();
      },
    };
    const client = await SignClient.init({
      projectId: "request-queue-test",
      storage,
      logger: "silent",
      metadata: { name: "wallet", description: "", url: "https://wallet.example", icons: [] },
    });
    const engine = client.engine as any;
    engine.requestQueueDelay = QUEUE_DELAY_MS / 1000;

    const emitted: number[] = [];
    client.on("session_request", (request) => emitted.push(request.id));

    const topic = "a".repeat(64);
    // what the engine does with a valid incoming request
    const receive = async (id: number) => {
      const request: PendingRequestTypes.Struct = {
        id,
        topic,
        params: { chainId: "eip155:1", request: { method: "personal_sign", params: [] } },
        verifyContext: { verified: { origin: "", validation: "UNKNOWN", verifyUrl: "" } },
      };
      await engine.setPendingSessionRequest(request);
      engine.addSessionRequestToSessionRequestQueue(request);
      engine.processSessionRequestQueue();
    };

    await receive(1);
    expect(emitted).to.eql([1]);

    // #when - the first request is answered, and its delete outlasts the queue delay
    writeMs = SLOW_WRITE_MS;
    engine.cleanupAfterResponse({ topic, response: { id: 1, jsonrpc: "2.0", result: "0x" } });
    await sleep(2 * QUEUE_DELAY_MS);
    writeMs = 0;
    await receive(2);
    await sleep(2 * SLOW_WRITE_MS);

    // #then - the second request is emitted
    expect(client.getPendingSessionRequests().map((r) => r.id)).to.eql([2]);
    expect(emitted).to.eql([1, 2]);
  });
});
