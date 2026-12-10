import { AuthTypes } from "./auth.js";
import { EngineTypes } from "./engine.js";
import { SignClientTypes } from "./client.js";
import { RelayerTypes } from "../core/relayer.js";
import { IStore } from "../core/store.js";

export declare namespace ProposalTypes {
  interface BaseRequiredNamespace {
    chains?: string[];
    methods: string[];
    events: string[];
  }

  type RequiredNamespace = BaseRequiredNamespace;

  type RequiredNamespaces = Record<string, RequiredNamespace>;
  type OptionalNamespaces = Record<string, RequiredNamespace>;
  type SessionProperties = Record<string, string>;
  type ScopedProperties = Record<string, unknown>;

  export interface Struct {
    id: number;
    /**
     * @deprecated in favor of expiryTimestamp
     */
    expiry?: number;
    expiryTimestamp: number;
    relays: RelayerTypes.ProtocolOptions[];
    proposer: {
      publicKey: string;
      metadata: SignClientTypes.Metadata;
    };
    requiredNamespaces: RequiredNamespaces;
    optionalNamespaces: OptionalNamespaces;
    sessionProperties?: SessionProperties;
    scopedProperties?: ScopedProperties;
    pairingTopic: string;
    // these two fields are for the legacy attestation
    attestation?: string;
    encryptedId?: string;
    /**
     * Wallet side: the proposal's App Signature `iss`, when it was signed. The session is pinned to
     * it from the start: see `SessionTypes.Struct.appDomain`.
     */
    appDomain?: string;
    requests?: {
      authentication?: AuthTypes.AuthenticateParams[];
      walletPay?: EngineTypes.WalletPayParams;
    };
  }
}

export declare namespace ProposalTypes {
  /**
   * A proposal as a wallet sees it. Verify v4: `proposer.metadata`'s `name`, `url` and `icons` are
   * what WalletConnect vouches for, never what the app claimed: `url` is `https://` and the verified
   * domain (always ASCII, punycode for an internationalised name), `name` and `icons` the name and
   * icon WalletConnect reviewed. Without them they are empty (`""`, `""`, `[]`). `description` and
   * `redirect` are the app's own.
   */
  export type WalletStruct = Omit<Struct, "attestation" | "encryptedId" | "appDomain">;
}

export type IProposal = IStore<number, ProposalTypes.Struct>;
