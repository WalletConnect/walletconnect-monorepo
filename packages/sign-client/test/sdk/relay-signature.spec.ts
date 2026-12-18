import { generateKeyPairSync, KeyObject, sign as signBytes } from "node:crypto";
import { expect, describe, it } from "vitest";
import { formatJsonRpcRequest, formatJsonRpcResult } from "@walletconnect/jsonrpc-utils";
import { RelayerTypes, SignClientTypes } from "@walletconnect/types";
import {
  hashMessage,
  LimitedSet,
  RelayDeliverySignatureResult,
  verifyRelayDeliverySignature,
} from "@walletconnect/utils";

import { ENGINE_QUEUE_STATES } from "../../src/index.js";
import { deleteClients, initTwoPairedClients, TEST_REQUEST_PARAMS } from "../shared/index.js";

type Delivery = Pick<
  RelayerTypes.MessageEvent,
  "topic" | "message" | "publishedAt" | "attestation" | "signature" | "tag"
>;
type SessionRequest = SignClientTypes.EventArguments["session_request"];

const BASE58BTC = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

const base58btc = (bytes: Uint8Array) => {
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex")}`);
  let out = "";
  while (n > BigInt(0)) {
    out = BASE58BTC[Number(n % BigInt(58))] + out;
    n /= BigInt(58);
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    out = `1${out}`;
  }
  return out;
};

const newKey = () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const raw = Buffer.from(publicKey.export({ format: "jwk" }).x as string, "base64url");
  return {
    privateKey,
    kid: `did:key:z${base58btc(Uint8Array.from([0xed, 0x01, ...raw]))}`,
  };
};

const KEY = newKey();
const KID = KEY.kid;
const OTHER_KEY = newKey();
const OTHER_KID = OTHER_KEY.kid;

const b64 = (json: unknown) => Buffer.from(JSON.stringify(json), "utf8").toString("base64url");

const sign = (delivery: Delivery, key: { privateKey: KeyObject; kid: string }) => {
  const header = b64({
    alg: "EdDSA",
    typ: "wc-delivery+jwt",
    kid: key.kid,
  });
  const claims = b64({
    topic: delivery.topic,
    messageSha256: hashMessage(delivery.message),
    attestationSha256:
      delivery.attestation === undefined ? undefined : hashMessage(delivery.attestation),
    publishedAt: delivery.publishedAt,
    tag: delivery.tag ?? 0,
    iat: Math.floor(Date.now() / 1000),
  });
  const signature = signBytes(null, Buffer.from(`${header}.${claims}`, "utf8"), key.privateKey);
  return `${header}.${claims}.${signature.toString("base64url")}`;
};

const tamper = (token: string) =>
  `${token.slice(0, -2)}${token[token.length - 2] === "A" ? "B" : "A"}${token.slice(-1)}`;

const relaySignatureOf = ({
  signature,
  message,
  publishedAt,
  tag,
  attestation,
}: Delivery): RelayerTypes.RelaySignature => ({
  token: signature as string,
  message,
  publishedAt,
  ...(tag !== undefined && { tag }),
  ...(typeof attestation === "string" && { attestation }),
});

const verifyReceived = (
  { topic, relaySignature }: SessionRequest,
  trustedKids: readonly string[],
) =>
  verifyRelayDeliverySignature({
    ...(relaySignature as RelayerTypes.RelaySignature),
    topic,
    trustedKids,
  });

const requestAndReceive = async (clients: any, topic: string) => {
  let received: SessionRequest | undefined;
  let stored: unknown;
  let persisted: any;
  await Promise.all([
    new Promise<void>((resolve) => {
      clients.B.once("session_request", async (payload: SessionRequest) => {
        received = payload;
        stored = clients.B.pendingRequest.get(payload.id);
        const records: any[] =
          (await clients.B.core.storage.getItem((clients.B.pendingRequest as any).storageKey)) ??
          [];
        persisted = records.find((record) => record.id === payload.id);
        await clients.B.respond({
          topic,
          response: formatJsonRpcResult(payload.id, "test response"),
        });
        resolve();
      });
    }),
    clients.A.request({ ...TEST_REQUEST_PARAMS, topic }),
  ]);
  expect(stored).to.eql(received);
  expect(persisted).to.exist;
  if (received?.relaySignature) {
    expect(persisted.relaySignature).to.eql(received.relaySignature);
  } else {
    expect(persisted).not.toHaveProperty("relaySignature");
  }
  return received as SessionRequest;
};

describe("Relay delivery signature", () => {
  it("passes through a signature added to the wallet's incoming delivery", async () => {
    const {
      clients,
      sessionA: { topic },
    } = await initTwoPairedClients({}, {}, { logger: "error" });
    let signer: ((delivery: Delivery) => string) | undefined;
    let shape: ((delivery: Delivery) => void) | undefined;
    let delivered: Delivery | undefined;
    const relayer = clients.B.core.relayer as any;
    const onProviderPayload = relayer.onProviderPayload.bind(relayer);
    relayer.onProviderPayload = (payload: any) => {
      const data: Delivery | undefined = payload?.params?.data;
      if (data?.topic === topic) {
        shape?.(data);
        // the unsigned case must not depend on whether the relay under test signs
        if (signer) data.signature = signer(data);
        else delete data.signature;
        delivered = { ...data };
      }
      return onProviderPayload(payload);
    };

    const ALL_KEYS = ["token", "message", "publishedAt", "tag", "attestation"];
    const cases: {
      signer?: (delivery: Delivery) => string;
      shape?: (delivery: Delivery) => void;
      kids: readonly string[];
      expected?: RelayDeliverySignatureResult;
      keys?: string[];
      include?: Partial<RelayerTypes.RelaySignature>;
    }[] = [
      {
        signer: (delivery) => sign(delivery, KEY),
        kids: [KID],
        expected: { kid: KID, validation: "VALID" },
      },
      {
        signer: (delivery) => sign(delivery, KEY),
        kids: [],
        expected: { kid: KID, validation: "UNKNOWN" },
      },
      {
        signer: (delivery) => sign(delivery, OTHER_KEY),
        kids: [KID],
        expected: { kid: OTHER_KID, validation: "UNKNOWN" },
      },
      {
        signer: (delivery) => tamper(sign(delivery, KEY)),
        kids: [KID],
        expected: { kid: KID, validation: "INVALID" },
      },
      {
        signer: () => "",
        kids: [KID],
        expected: { kid: "", validation: "INVALID" },
      },
      {
        signer: (delivery) => sign(delivery, KEY),
        shape: (delivery) => {
          delete delivery.tag;
          delete delivery.attestation;
        },
        kids: [KID],
        expected: { kid: KID, validation: "VALID" },
        keys: ["token", "message", "publishedAt"],
      },
      {
        signer: (delivery) => sign(delivery, KEY),
        shape: (delivery) => {
          delivery.tag = 0;
          delivery.attestation = "";
        },
        kids: [KID],
        expected: { kid: KID, validation: "VALID" },
        include: { tag: 0, attestation: "" },
      },
      {
        signer: (delivery) => {
          const token = sign(delivery, KEY);
          // what the SDK's JSON parser hands the engine for the signed "123n"
          (delivery as any).attestation = BigInt(123);
          return token;
        },
        shape: (delivery) => {
          delivery.attestation = "123n";
        },
        kids: [KID],
        expected: { kid: KID, validation: "INVALID" },
        keys: ["token", "message", "publishedAt", "tag"],
      },
      { kids: [KID] },
    ];
    for (const { signer: nextSigner, shape: nextShape, kids, expected, keys, include } of cases) {
      signer = nextSigner;
      shape = nextShape;
      delivered = undefined;
      const request = await requestAndReceive(clients, topic);
      if (!expected) {
        expect(request).not.toHaveProperty("relaySignature");
        continue;
      }
      expect(delivered).to.exist;
      expect(request.relaySignature).to.have.all.keys(keys ?? ALL_KEYS);
      if (include) expect(request.relaySignature).to.include(include);
      expect(() => JSON.stringify(request)).not.to.throw();
      expect(request.relaySignature).to.eql(relaySignatureOf(delivered as Delivery));
      expect(verifyReceived(request, kids)).to.eql(expected);
    }
    await deleteClients(clients);
  });

  it("keeps the stored signature when the delivery is replayed unsigned", async () => {
    const {
      clients,
      sessionA: { topic },
    } = await initTwoPairedClients({}, {}, { logger: "error" });
    let signing = true;
    let delivered: Delivery | undefined;
    const relayer = clients.B.core.relayer as any;
    const onProviderPayload = relayer.onProviderPayload.bind(relayer);
    relayer.onProviderPayload = (payload: any) => {
      const data: Delivery | undefined = payload?.params?.data;
      if (signing && data?.topic === topic) {
        data.signature = sign(data, KEY);
        delivered = { ...data };
      }
      return onProviderPayload(payload);
    };
    const engine = clients.B.engine as any;
    const nextRequest = () =>
      new Promise<SessionRequest>((resolve) => clients.B.once("session_request", resolve));

    const firstReceived = nextRequest();
    const response = clients.A.request({ ...TEST_REQUEST_PARAMS, topic });
    const first = await firstReceived;
    expect(first.relaySignature).to.eql(relaySignatureOf(delivered as Delivery));
    expect(verifyReceived(first, [KID])).to.eql({ kid: KID, validation: "VALID" });

    // state after a restart: nothing emitted, an idle empty queue, the record still stored
    signing = false;
    engine.emittedSessionRequests = new LimitedSet({ limit: 500 });
    engine.sessionRequestQueue = { state: ENGINE_QUEUE_STATES.idle, queue: [] };
    const replayReceived = nextRequest();
    await engine.onProviderMessageEvent({
      topic,
      message: delivered?.message,
      publishedAt: Date.now(),
    });
    const replayed = await replayReceived;
    expect(replayed).to.eql(clients.B.pendingRequest.get(first.id));
    expect(replayed.relaySignature).to.eql(first.relaySignature);
    expect(verifyReceived(replayed, [KID])).to.eql({ kid: KID, validation: "VALID" });

    await clients.B.respond({
      topic,
      response: formatJsonRpcResult(first.id, "test response"),
    });
    await response;
    await deleteClients(clients);
  });

  it("drops the stored signature when the same id arrives unsigned with another message", async () => {
    const {
      clients,
      sessionA: { topic },
    } = await initTwoPairedClients({}, {}, { logger: "error" });
    let signing = true;
    const relayer = clients.B.core.relayer as any;
    const onProviderPayload = relayer.onProviderPayload.bind(relayer);
    relayer.onProviderPayload = (payload: any) => {
      const data: Delivery | undefined = payload?.params?.data;
      if (signing && data?.topic === topic) data.signature = sign(data, KEY);
      return onProviderPayload(payload);
    };
    const engine = clients.B.engine as any;
    const nextRequest = () =>
      new Promise<SessionRequest>((resolve) => clients.B.once("session_request", resolve));

    const firstReceived = nextRequest();
    const response = clients.A.request({ ...TEST_REQUEST_PARAMS, topic });
    const first = await firstReceived;
    expect(verifyReceived(first, [KID])).to.eql({ kid: KID, validation: "VALID" });

    signing = false;
    engine.emittedSessionRequests = new LimitedSet({ limit: 500 });
    engine.sessionRequestQueue = { state: ENGINE_QUEUE_STATES.idle, queue: [] };
    const params = {
      ...first.params,
      request: { ...first.params.request, params: ["other"] },
    };
    const message = await clients.B.core.crypto.encode(
      topic,
      formatJsonRpcRequest("wc_sessionRequest", params, first.id),
    );
    const otherReceived = nextRequest();
    await engine.onProviderMessageEvent({ topic, message, publishedAt: Date.now() });
    const other = await otherReceived;
    expect(other.params).to.eql(params);
    expect(other).not.toHaveProperty("relaySignature");
    expect(clients.B.pendingRequest.get(first.id).relaySignature).to.be.undefined;
    const persisted: any[] =
      (await clients.B.core.storage.getItem((clients.B.pendingRequest as any).storageKey)) ?? [];
    expect(persisted.find((record) => record.id === first.id)).not.toHaveProperty("relaySignature");

    await clients.B.respond({
      topic,
      response: formatJsonRpcResult(first.id, "test response"),
    });
    await response;
    await deleteClients(clients);
  });

  describe.skipIf(!process.env.TEST_SIGNING_RELAY_KID)("with a signing relay", () => {
    it("passes through the relay's own signature", async () => {
      const kid = process.env.TEST_SIGNING_RELAY_KID as string;
      const {
        clients,
        sessionA: { topic },
      } = await initTwoPairedClients({}, {}, { logger: "error" });
      const request = await requestAndReceive(clients, topic);
      expect(verifyReceived(request, [kid])).to.eql({ kid, validation: "VALID" });
      await deleteClients(clients);
    });
  });
});
