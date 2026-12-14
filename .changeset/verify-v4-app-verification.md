---
"@walletconnect/sign-client": major
"@walletconnect/types": major
"@walletconnect/core": minor
---

**Breaking: Verify v4.** Wallets see the app's verified identity in its usual metadata, and never its self-asserted name, url or icons. `verifyContext` stays, filled from Verify v4.

- **The app's metadata keeps its shape** (`name`, `description`, `url`, `icons`, `redirect?`, `verifyUrl?`, plus the new `organizationName?`) on `session_proposal`'s `params.proposer.metadata`, `session_authenticate`'s `params.requester.metadata`, and a wallet's sessions (`peer.metadata`), stored proposals, authenticate requests and pairings. On the wallet side:
  - `url` is `https://` and the domain the app's App Signature was verified for, from WalletConnect's signed statement (always ASCII: punycode, never Unicode); `name` and `icons` are the name and icon WalletConnect reviewed (Business verified).
  - New `organizationName`: the legal name of the app's organization as WalletConnect reviewed it, only from the statement and only when the organization is Business verified; absent otherwise, and never the app's own.
  - Without a valid statement (unsigned, Sign v2 without the Relay's `appMetadata`, link mode, or a statement that doesn't check out) they are empty: `""`, `""`, `[]`.
  - `description`, `redirect` and `verifyUrl` stay the app's own. `metadata.verifyUrl` is `@deprecated`.
  - A session whose proposal was unsigned takes the identity of the request that pins it.
  - **Sign v3:** the statement is the Relay's `appMetadata.statement`, used once the SDK checked it, that the app's signature is for that message, and that it's by the statement key its `kid` names (the RFC 7638 thumbprint of one of the statement's keys; any other `kid` gives no identity). **Sign v2:** the same, when the Relay delivers `appMetadata` (`message_v2.received` or `irn_subscription` data), mismatch included.
- **`verifyContext` stays** on `session_proposal`, `session_request`, `session_authenticate`, pending session requests and pending authenticate requests, filled from Verify v4:
  - `validation`: `VALID` when the statement established the app's domain, else `UNKNOWN`. Never `INVALID`.
  - `origin`: `https://` and that domain, else `""`.
  - `isScam`: the statement's or the Relay's scam flag.
  - New `isSimilarTo`: the domain the app's domain looks confusingly like, the statement's, else the Relay's. Absent when neither flagged one.
  - New `organizationName`: as on the metadata.
  - `verifyUrl`: the app's `metadata.verifyUrl`, else the default Verify server. Wallets no longer fetch the legacy attestation.
- `session_proposal`'s `params` is a `ProposalTypes.WalletStruct`: no `attestation`, `encryptedId` or `appDomain`.
- **A mismatched App Signature is not shown at all (Sign v3, and Sign v2 with the Relay's `appMetadata`).**
  - A message whose signature is for another message is dropped. A request is answered with the JSON-RPC error `{ code: -32600, message: "app_signature_mismatch" }`. The new `app_signature_mismatch` event fires with `{ topic, id?, method? }`.
  - A mismatched proposal makes `pair()` reject with `app_signature_mismatch`.
- **A session stays signed.** A wallet pins a session to the first domain that signs on it (the proposal's or authenticate request's `iss`, else the first signed request's), stored as the session's `appDomain`. Once pinned, an unsigned request, or one signed by another domain, is dropped, answered with `{ code: -32600, message: "app_signature_required" }` or `"app_signature_domain_changed"`, and the new `app_signature_required` (`{ topic, id?, method?, domain }`) or `app_signature_domain_changed` (`{ ..., signedBy }`) event fires. On Sign v2 this covers `wc_sessionRequest`, link mode aside.
- **apps can sign their messages:** `SignClient.init({ appSignature: { callback } })`.
  - The callback gets `{ request, requestJson }` and returns `{ appSignature }`. The JWT's claims are `iss`, `sub` (over `requestJson`) and `exp`; nothing covers the encrypted bytes, and a wallet ignores any `cth`.
  - **Sign v3:** it signs the proposal and every message, and also gets `cnx`, the JWT's required `cnx` claim: the connectionId, or for the proposal the request's `bindingPub`.
  - **Sign v2:** it signs session proposals (including the fallback offer), session requests and authenticate requests. `sub` covers the plaintext, as on Sign v3. The Relay mints no legacy attestation: wallets on older SDKs get `attestation: ""` and show `UNKNOWN`. The JWT is sent as the `appSignature` param of `irn_publish` / `wc_proposeSession`, or the `appSignature` field over HTTP. With a callback, the old Verify attestation (verify-server iframe and `attestation` param) is no longer fetched.
  - If the callback throws, the call fails with `app_signature_failed`, and nothing is sent unsigned.
  - A send retried after its JWT's `exp` (less 10 s) calls the callback again and sends the new JWT; an expired JWT is never resent. Wallets never check `exp`.
- **A request must come under its method's tag (wallets), per `SignClient.init({ tagCheck })`:** a relay-delivered request whose envelope tag isn't its method's request tag (a missing tag included) fires the new `tag_mismatch` event (`{ topic, id?, method?, tag?, expectedTag, reason }`). `"observe"`, the default, logs it and handles the request as usual; `"enforce"` drops it and answers `{ code: -32600, message: "tag_mismatch" }`; `"off"` skips the check. Responses and link mode requests aren't checked.
- `RelayerTypes.PublishOptions` gains `appSignature` and `refreshAppSignature`. `@walletconnect/utils` gains `hashPlaintext`, `decodeAppSignatureClaims` and `isAppSignatureExpired`.
