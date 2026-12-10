import { RelayerTypes } from "../core/relayer.js";
import { IStore } from "../core/store.js";
import { SignClientTypes } from "./client.js";
import { ProposalTypes } from "./proposal.js";
import { AuthTypes } from "./auth.js";
import { EngineTypes } from "./engine.js";
export declare namespace SessionTypes {
  type Expiry = number;

  interface BaseNamespace {
    chains?: string[];
    accounts: string[];
    methods: string[];
    events: string[];
  }

  type Namespace = BaseNamespace;

  type Namespaces = Record<string, Namespace>;

  type SessionProperties = ProposalTypes.SessionProperties;
  type ScopedProperties = ProposalTypes.ScopedProperties;

  interface SessionConfig {
    disableDeepLink?: boolean;
  }

  interface Struct {
    topic: string;
    pairingTopic: string;
    relay: RelayerTypes.ProtocolOptions;
    expiry: Expiry;
    acknowledged: boolean;
    controller: string;
    namespaces: Namespaces;
    requiredNamespaces: ProposalTypes.RequiredNamespaces;
    optionalNamespaces: ProposalTypes.OptionalNamespaces;
    sessionProperties?: SessionProperties;
    scopedProperties?: ScopedProperties;
    sessionConfig?: SessionConfig;
    self: {
      publicKey: string;
      metadata: SignClientTypes.Metadata;
    };
    peer: {
      publicKey: string;
      /**
       * App side: the wallet's metadata. Wallet side, Verify v4: the app's `name`, `url` and
       * `icons` are what WalletConnect vouches for (empty without it), never what the app claimed;
       * see `ProposalTypes.WalletStruct`.
       */
      metadata: SignClientTypes.Metadata;
    };
    authentication?: AuthTypes.Cacao[];
    /**
     * Wallet side, Verify v4: the domain this session is pinned to, the first that signed on it
     * (the proposal's or authenticate request's App Signature `iss`, else the first accepted signed
     * `wc_sessionRequest`'s). Once set, a `wc_sessionRequest` that is unsigned or signed by another
     * domain is dropped, never shown, and answered with an error (`app_signature_required` /
     * `app_signature_domain_changed`).
     */
    appDomain?: string;
    walletPayResult?: EngineTypes.WalletPayResult[];
    transportType?: RelayerTypes.TransportType;
  }
}

export type ISession = IStore<string, SessionTypes.Struct>;
