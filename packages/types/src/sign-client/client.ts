import { Logger } from "@walletconnect/logger";
import EventEmmiter from "events";
import { CoreTypes, ICore } from "../core/core.js";
import { IEngine } from "./engine.js";
import { IPendingRequest } from "./pendingRequest.js";
import { IProposal, ProposalTypes } from "./proposal.js";
import { ISession, SessionTypes } from "./session.js";
import { Verify } from "../core/verify.js";
import { IAuth, AuthTypes } from "./auth.js";
import { RelayerTypes } from "../core/relayer.js";

export declare namespace SignClientTypes {
  type Event =
    | "session_proposal"
    | "session_update"
    | "session_extend"
    | "session_ping"
    | "session_delete"
    | "session_expire"
    | "session_request"
    | "session_request_sent"
    | "session_event"
    | "session_authenticate"
    | "proposal_expire"
    | "session_request_expire"
    | "session_connect"
    | "app_signature_mismatch"
    | "app_signature_required"
    | "app_signature_domain_changed"
    | "app_statement_invalid"
    | "tag_mismatch";

  interface BaseEventArgs<T = unknown> {
    id: number;
    topic: string;
    params: T;
  }
  interface EventArguments {
    /**
     * Verify v4: `params.proposer.metadata`'s `name`, `url` and `icons` are what WalletConnect
     * vouches for (empty without it), never what the app claimed. See `ProposalTypes.WalletStruct`.
     */
    session_proposal: {
      /** Filled from Verify v4; read `isScam` and `isSimilarTo` here. See `Verify.Context`. */
      verifyContext: Verify.Context;
    } & Omit<BaseEventArgs<ProposalTypes.WalletStruct>, "topic">;
    session_update: BaseEventArgs<{ namespaces: SessionTypes.Namespaces }>;
    session_extend: Omit<BaseEventArgs, "params">;
    session_ping: Omit<BaseEventArgs, "params">;
    session_delete: Omit<BaseEventArgs, "params">;
    session_expire: { topic: string };
    session_request: {
      /** Filled from Verify v4; read `isScam` and `isSimilarTo` here. See `Verify.Context`. */
      verifyContext: Verify.Context;
    } & BaseEventArgs<{
      request: { method: string; params: any; expiryTimestamp?: number };
      chainId: string;
    }>;
    session_request_sent: {
      request: { method: string; params: any };
      topic: string;
      chainId: string;
      id: number;
    };
    session_event: BaseEventArgs<{
      event: { name: string; data: any };
      chainId: string;
    }>;
    /**
     * Verify v4: `params.requester.metadata`'s `name`, `url` and `icons` are what WalletConnect
     * vouches for (empty without it), never what the app claimed.
     */
    session_authenticate: {
      /** Filled from Verify v4; read `isScam` and `isSimilarTo` here. See `Verify.Context`. */
      verifyContext: Verify.Context;
      transportType?: RelayerTypes.TransportType;
    } & BaseEventArgs<AuthTypes.AuthRequestEventArgs>;
    proposal_expire: { id: number };
    session_request_expire: { id: number };
    session_connect: { session: SessionTypes.Struct };
    /**
     * Sign v3, wallet: a proposal or message whose App Signature is for another one. It was
     * dropped and never shown; a request was answered with an error.
     */
    app_signature_mismatch: { topic: string; id?: number; method?: string };
    /**
     * Wallet: an unsigned request on a session pinned to `domain`, the first domain that signed on
     * it. It was dropped and never shown; it was answered with an `app_signature_required` error.
     */
    app_signature_required: { topic: string; id?: number; method?: string; domain: string };
    /**
     * Wallet: a request signed by `signedBy` on a session pinned to another `domain`. It was
     * dropped and never shown; it was answered with an `app_signature_domain_changed` error.
     */
    app_signature_domain_changed: {
      topic: string;
      id?: number;
      method?: string;
      domain: string;
      signedBy: string;
    };
    /**
     * Wallet: a signed proposal or request whose Verify v4 identity statement didn't check out
     * (`reason`: `statement_missing`, `statement_malformed`, `statement_unknown_key`,
     * `statement_bad_signature`, `statement_expired`, `statement_domain_mismatch` or
     * `statement_app_key_mismatch`). It was delivered, with the app's `name`, `url` and `icons`
     * empty. `domain` is the App Signature's `iss`.
     */
    app_statement_invalid: {
      topic: string;
      id?: number;
      method?: string;
      domain?: string;
      reason: string;
    };
    /**
     * A relay-delivered request whose envelope `tag` (undefined when the Relay sent none) isn't
     * its method's request tag, `expectedTag` (e.g. a `wc_sessionRequest` under 1109 instead of
     * 1108). On Sign v3, the message's tag (e.g. a `wc_sessionRequest` sent as an event). The Relay decides whether a Sign v2 message must be signed from its tag, so a request
     * under another tag could dodge that. With `tagCheck: "enforce"` it was dropped and never
     * shown, and answered with a `tag_mismatch` error; with `"observe"` (the default) it's handled
     * as usual. Never fired with `"off"`. `reason` is always `tag_mismatch`. Link mode requests
     * aren't checked.
     */
    tag_mismatch: {
      topic: string;
      id?: number;
      method?: string;
      tag?: number;
      expectedTag: number;
      reason: "tag_mismatch";
    };
  }

  type Metadata = CoreTypes.Metadata;

  /**
   * Verify v4: what to do with a relay-delivered request that came under another method's tag.
   * - `off`: no check.
   * - `observe` (default): fire `tag_mismatch`, log it at debug, and handle the request as usual.
   * - `enforce`: fire `tag_mismatch`, drop the request and answer it with a `tag_mismatch` error.
   */
  type TagCheck = "off" | "observe" | "enforce";

  type SignConfig = {
    /**
     * Disables the sequential processing of session requests.
     *
     * WARNING: The WalletConnect system has an at-least-once delivery guarantee,
     * which means the same message may be delivered multiple times.
     *
     * When this option is enabled, you MUST implement your own message
     * deduplication logic to prevent processing duplicate requests.
     * This is especially important during the first second after
     * initialization when duplicate events are more likely to occur.
     *
     * @default false
     */
    disableRequestQueue?: boolean;
  };

  interface Options extends CoreTypes.Options {
    core?: ICore;
    metadata?: Metadata;
    signConfig?: SignConfig;
    /** Sign v3 apps: sign the proposal and every message for Verify v4. */
    appSignature?: Verify.AppSignatureOptions;
    /**
     * Wallets, Verify v4: the identity statement keys to trust, by `kid`, replacing the built-in
     * list. For local development and tests. Each an EC P-384 JWK (`crv`, `x`, `y`) or an AKP
     * ML-DSA-44 JWK (`alg: "ML-DSA-44"`, `pub`); any other key, P-256 included, is ignored.
     */
    verifyStatementKeys?: Record<
      string,
      { kty: string; crv?: string; x?: string; y?: string; alg?: string; pub?: string }
    >;
    /**
     * Verify v4: what to do with a request that came under another method's tag. Defaults to
     * `observe`. See `TagCheck`.
     */
    tagCheck?: TagCheck;
  }
}

export abstract class ISignClientEvents extends EventEmmiter {
  constructor() {
    super();
  }

  public abstract emit: <E extends SignClientTypes.Event>(
    event: E,
    args: SignClientTypes.EventArguments[E],
  ) => boolean;

  public abstract on: <E extends SignClientTypes.Event>(
    event: E,
    listener: (args: SignClientTypes.EventArguments[E]) => any,
  ) => this;

  public abstract once: <E extends SignClientTypes.Event>(
    event: E,
    listener: (args: SignClientTypes.EventArguments[E]) => any,
  ) => this;

  public abstract off: <E extends SignClientTypes.Event>(
    event: E,
    listener: (args: SignClientTypes.EventArguments[E]) => any,
  ) => this;

  public abstract removeListener: <E extends SignClientTypes.Event>(
    event: E,
    listener: (args: SignClientTypes.EventArguments[E]) => any,
  ) => this;

  public abstract removeAllListeners: <E extends SignClientTypes.Event>(event: E) => this;
}

export abstract class ISignClient {
  public readonly protocol = "wc";
  public readonly version = 2;

  public abstract readonly name: string;
  public abstract readonly context: string;
  public abstract readonly metadata: SignClientTypes.Metadata;

  public abstract core: ICore;
  public abstract logger: Logger;
  public abstract events: ISignClientEvents;
  public abstract engine: IEngine;
  public abstract session: ISession;
  public abstract proposal: IProposal;
  public abstract pendingRequest: IPendingRequest;
  public abstract readonly appSignature?: Verify.AppSignatureOptions;
  public abstract readonly verifyStatementKeys?: SignClientTypes.Options["verifyStatementKeys"];
  public abstract readonly tagCheck: SignClientTypes.TagCheck;
  public abstract auth: IAuth;
  public abstract signConfig?: SignClientTypes.SignConfig;

  constructor(public opts?: SignClientTypes.Options) {}

  public abstract connect: IEngine["connect"];
  public abstract pair: IEngine["pair"];
  public abstract approve: IEngine["approve"];
  public abstract reject: IEngine["reject"];
  public abstract update: IEngine["update"];
  public abstract extend: IEngine["extend"];
  public abstract request: IEngine["request"];
  public abstract respond: IEngine["respond"];
  public abstract ping: IEngine["ping"];
  public abstract emit: IEngine["emit"];
  public abstract disconnect: IEngine["disconnect"];
  public abstract find: IEngine["find"];
  public abstract getPendingSessionRequests: IEngine["getPendingSessionRequests"];
  /**
   * @deprecated `authenticate` is deprecated and will be removed in a future release.
   * Use `connect()`'s `authentication` instead to establish an authenticated session.
   */
  public abstract authenticate: IEngine["authenticate"];
  public abstract formatAuthMessage: IEngine["formatAuthMessage"];
  public abstract approveSessionAuthenticate: IEngine["approveSessionAuthenticate"];
  public abstract rejectSessionAuthenticate: IEngine["rejectSessionAuthenticate"];
}
