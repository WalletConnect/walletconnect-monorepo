import { Logger } from "@walletconnect/logger";
import { IKeyValueStorage } from "@walletconnect/keyvaluestorage";
import { ICore } from "./core.js";

export declare namespace Verify {
  /**
   * @deprecated Will be removed in a future release. What a wallet knows about who sent a
   * proposal or request: since Verify v4, filled from the app's App Signature and WalletConnect's
   * signed statement, no longer from the Verify v2/v3 attestation:
   * - `validation`: `VALID` when the statement established the app's domain, else `UNKNOWN`. Never
   *   `INVALID`: a message whose App Signature is for another message is dropped, never shown.
   * - `origin`: `https://` and that verified domain, else "".
   * - `isScam`: the statement's or the Relay's scam flag.
   * - `verifyUrl`: the app's (deprecated) `metadata.verifyUrl`, else the default Verify server.
   *
   * The verified name, url and icons are also the app's metadata `name`, `url` and `icons`.
   */
  export interface Context {
    verified: {
      origin: string;
      validation: "UNKNOWN" | "VALID" | "INVALID";
      verifyUrl: string;
      isScam?: boolean;
    };
  }

  /**
   * What the app's App Signature callback signs: one outgoing message. On Sign v3, the proposal
   * and every message; on Sign v2, session proposals, session requests and authenticate requests.
   */
  export interface AppSignatureParams {
    /** The plaintext JSON-RPC request (or response) object. */
    request: Record<string, unknown>;
    /**
     * `request` exactly as sent, as JSON text. The JWT's `sub` is base64url (no padding) of
     * SHA-256 over its UTF-8 bytes. Hash this string; re-serializing `request` may differ.
     */
    requestJson: string;
    /**
     * Sign v3 only: the connection the message is for, to put verbatim in the JWT's `cnx` claim.
     * The Relay refuses a Sign v3 App Signature whose `cnx` is missing or names another connection,
     * so a signature can't be replayed on another connection. A message on a connection: its
     * connectionId (a decimal string). The proposal, signed before any connectionId exists: the
     * request's `bindingPub` (base64url, no padding), a key the wallet derives from the URI's
     * `symKey`. Absent on Sign v2, whose signatures carry no `cnx`.
     */
    cnx?: string;
  }

  export interface AppSignatureOptions {
    /** Returns the `appSignature` JWT, usually from the app's backend. Throwing fails the call. */
    callback: (params: AppSignatureParams) => Promise<{ appSignature: string }>;
  }
}

export abstract class IVerify {
  public abstract readonly context: string;

  constructor(
    public core: ICore,
    public logger: Logger,
    public store: IKeyValueStorage,
  ) {}

  public abstract register(params: {
    id: string;
    decryptedId: string;
  }): Promise<string | undefined>;

  public abstract resolve(params: {
    attestationId?: string;
    hash?: string;
    encryptedId?: string;
    verifyUrl?: string;
  }): Promise<{ origin: string; isScam?: boolean }>;
}
