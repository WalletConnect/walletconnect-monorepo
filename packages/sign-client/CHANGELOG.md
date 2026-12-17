# @walletconnect/sign-client

## 2.27.0

### Minor Changes

- [#7426](https://github.com/WalletConnect/walletconnect-monorepo/pull/7426) [`6a484b2`](https://github.com/WalletConnect/walletconnect-monorepo/commit/6a484b26160260db3ca16ee7773ec666bd84f180) Thanks [@glethuillier](https://github.com/glethuillier)! - A signed `session_request` carries the relay's delivery signature as `relaySignature` (`token`, `message`, `publishedAt`, and `tag` and `attestation` when delivered), also kept on the pending request. The SDK does not verify it: only a `VALID` result from `verifyRelayDeliverySignature`, called with relay keys the app trusts, proves one of those keys signed that delivery; `UNKNOWN`, `INVALID` and a missing `relaySignature` prove nothing. `VALID` says the relay delivered the envelope, not who wrote the request.

### Patch Changes

- [#7385](https://github.com/WalletConnect/walletconnect-monorepo/pull/7385) [`3d0921e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/3d0921ee28e250c2a15e4dcc9cff8ba3d9a8b516) Thanks [@mr-zwets](https://github.com/mr-zwets)! - Report TVF tx hashes only for methods in `TVF_METHODS`. A string result of any other method, such as a `personal_sign` or `eth_signTypedData_v4` signature, was published to the relay as a tx hash, outside the encrypted payload.

- Updated dependencies [[`3ee86b7`](https://github.com/WalletConnect/walletconnect-monorepo/commit/3ee86b7c8bff0d8eb7f00903bc5ae7a93245dc6f), [`6a484b2`](https://github.com/WalletConnect/walletconnect-monorepo/commit/6a484b26160260db3ca16ee7773ec666bd84f180), [`e8d2cf4`](https://github.com/WalletConnect/walletconnect-monorepo/commit/e8d2cf4d59c5e5e856cdf9879ddd57966250f311)]:
  - @walletconnect/core@2.27.0
  - @walletconnect/types@2.27.0
  - @walletconnect/utils@2.27.0

## 2.26.2

### Patch Changes

- [#7416](https://github.com/WalletConnect/walletconnect-monorepo/pull/7416) [`14d9bff`](https://github.com/WalletConnect/walletconnect-monorepo/commit/14d9bff2a127d859eedfd5efc5fbc0ca2d9293b6) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Fixed a `session_request` that was never emitted when it arrived while the previous, already answered request was still being deleted from a slow storage.

- Updated dependencies []:
  - @walletconnect/utils@2.26.2
  - @walletconnect/core@2.26.2
  - @walletconnect/types@2.26.2

## 2.26.1

### Patch Changes

- [#7400](https://github.com/WalletConnect/walletconnect-monorepo/pull/7400) [`4facf8a`](https://github.com/WalletConnect/walletconnect-monorepo/commit/4facf8a101aeaa908765f3a7cbac15e2c986995b) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - Leave `verified.origin` empty when the verify context validation is `UNKNOWN`. This aligns the verify context with the Swift and Kotlin SDKs.

- [#7395](https://github.com/WalletConnect/walletconnect-monorepo/pull/7395) [`ade4b95`](https://github.com/WalletConnect/walletconnect-monorepo/commit/ade4b95a26963572b3fd88b2eb9e0c7c21d721cf) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - Ship consumer ProGuard/R8 rules for JNA and the yttrium uniffi bindings so minified Android release builds (default in Expo SDK 58) no longer fail with `Missing class java.awt.Component`.

- [#7398](https://github.com/WalletConnect/walletconnect-monorepo/pull/7398) [`d3da6ff`](https://github.com/WalletConnect/walletconnect-monorepo/commit/d3da6ff2d5929e40d520553c42fa3a17ef612cd8) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - Harden `isAppInstalled` on iOS: resolve `false` for `nil`, empty or malformed input instead of querying `(null)://`, accept `scheme`, `scheme://` and full URLs, never reject, and call `canOpenURL` on the main queue. Add `getInstalledApps(identifiers)` (URL schemes on iOS, package names on Android) to check many apps in one native call; it is exposed on `global.Application` when the WalletConnect native module is used.

- [#7397](https://github.com/WalletConnect/walletconnect-monorepo/pull/7397) [`11700eb`](https://github.com/WalletConnect/walletconnect-monorepo/commit/11700ebf6424e4402bdfd268ba7102e34ead5326) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - Import `ox` through its `ox/Secp256k1` and `ox/Signature` subpaths so importing `@walletconnect/utils` no longer loads `ox`'s BLS module and `@noble/curves/bls12-381`, whose import-time precomputation slowed React Native startup.

- [#7402](https://github.com/WalletConnect/walletconnect-monorepo/pull/7402) [`9ee21ff`](https://github.com/WalletConnect/walletconnect-monorepo/commit/9ee21ff1eae8089b51a75fd8fe117bb2c7a14715) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - Link mode verify context now resolves to `UNKNOWN`. Link mode traffic is not attested by the Verify server, so link mode requests report `UNKNOWN` validation.

- Updated dependencies [[`ade4b95`](https://github.com/WalletConnect/walletconnect-monorepo/commit/ade4b95a26963572b3fd88b2eb9e0c7c21d721cf), [`d3da6ff`](https://github.com/WalletConnect/walletconnect-monorepo/commit/d3da6ff2d5929e40d520553c42fa3a17ef612cd8), [`11700eb`](https://github.com/WalletConnect/walletconnect-monorepo/commit/11700ebf6424e4402bdfd268ba7102e34ead5326), [`751039e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/751039e2a1102f03c23632f8f478f557091ee5dc)]:
  - @walletconnect/types@2.26.1
  - @walletconnect/utils@2.26.1
  - @walletconnect/core@2.26.1

## 2.26.0

### Patch Changes

- Updated dependencies [[`c247899`](https://github.com/WalletConnect/walletconnect-monorepo/commit/c247899075d017d1463f86adfebd9694b51f8ef8), [`22c6e93`](https://github.com/WalletConnect/walletconnect-monorepo/commit/22c6e93660889e7ea8f252fb2533969a61351062)]:
  - @walletconnect/utils@2.26.0
  - @walletconnect/types@2.26.0
  - @walletconnect/core@2.26.0

## 2.25.0

### Patch Changes

- [#7341](https://github.com/WalletConnect/walletconnect-monorepo/pull/7341) [`44395d0`](https://github.com/WalletConnect/walletconnect-monorepo/commit/44395d007904ffe5264a9b2247548028ebd1f824) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Fail closed when CACAO signature verification throws, and stop those throws escaping
  the authenticate response handler.

  `verifySignature` throws rather than returning `false` on several attacker-controlled
  inputs: an unknown `s.t` hits its `default:` branch, a malformed eip191 signature
  throws out of `Signature.fromHex`/`recoverAddress`, and a non-CAIP-2 chain in `iss`
  throws before the eip1271 request is made. `validateSignedCacao` guarded only
  `formatMessage`, so those propagated to callers.

  On the dapp side that escaped `onAuthenticate`, an async event listener whose rejection
  nothing observed, so `authenticate()` stayed pending until the one hour request expiry
  instead of rejecting — and under node's default unhandled-rejection handling the
  process exited. `validateSignedCacao` now fails closed, keeping its documented boolean
  contract, and the authenticate response handler routes any remaining failure to the
  same rejection path.

  Also models `uri` on `AuthTypes.CacaoPayload`, since `formatMessage` signs `aud || uri`
  and a wallet may send either.

- [#7341](https://github.com/WalletConnect/walletconnect-monorepo/pull/7341) [`f5ac876`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f5ac876aaa27cc8dc87e5cb38dba13d50055d633) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Abort authenticated session settlement when a CACAO fails signature verification.

  On the dapp side, a `wc_sessionAuthenticate` response whose CACAO failed verification
  rejected the caller's promise but did not stop the handler, so a session was still
  derived, subscribed and persisted from the unverified payload — leaving a session in
  `client.session` for an account nobody proved control of, even though the application
  had been told that verification failed.

  Applications that relied on a session appearing despite a rejected `authenticate()`
  promise will no longer receive one.

- [#7341](https://github.com/WalletConnect/walletconnect-monorepo/pull/7341) [`896c6b0`](https://github.com/WalletConnect/walletconnect-monorepo/commit/896c6b01bf8ea0a80dbd44b3fcd0124b6f1fca49) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Bind `wc_sessionAuthenticate` responses to the request that was sent.

  A verified signature only proves that the address in `iss` signed the CACAO's own
  payload. `validateSignedCacao` reconstructs the signed message from that same
  payload and does not take the request as an argument, so it cannot tell an answer
  to this request apart from a genuine CACAO the same wallet issued for a different
  site — and no caller compared `domain`, `aud` or `nonce` either. A CACAO a user
  signed for one site was therefore accepted by an unrelated dapp.

  Authenticate responses are now checked against the originating request with the new
  `isCacaoBoundToRequest` export from `@walletconnect/utils`, which compares `domain`,
  `aud` and `nonce`, requires the chain in `iss` to have been requested, and enforces
  `exp`/`nbf`. Fields that wallets legitimately rewrite are deliberately not compared:
  `populateAuthPayload` appends the recap statement, rewrites `resources` and narrows
  `chains`, so comparing those would reject every conformant wallet.

- Updated dependencies [[`44395d0`](https://github.com/WalletConnect/walletconnect-monorepo/commit/44395d007904ffe5264a9b2247548028ebd1f824), [`896c6b0`](https://github.com/WalletConnect/walletconnect-monorepo/commit/896c6b01bf8ea0a80dbd44b3fcd0124b6f1fca49)]:
  - @walletconnect/utils@2.25.0
  - @walletconnect/types@2.25.0
  - @walletconnect/core@2.25.0

## 2.24.0

### Minor Changes

- [#7329](https://github.com/WalletConnect/walletconnect-monorepo/pull/7329) [`fa9227f`](https://github.com/WalletConnect/walletconnect-monorepo/commit/fa9227f783944dbdaefe6fc03c4de70c2ff9c194) Thanks [@jakubuid](https://github.com/jakubuid)! - Collect TVF transaction hashes for Stellar: compute the canonical transaction hash from signed `stellar_signXDR` envelopes (V0, V1 and fee-bump — with the signature-array scan hardened against signatures ending in zero bytes) and extract `tx_hash` from `stellar_signAndSubmitXDR` responses.

### Patch Changes

- Updated dependencies [[`499fb78`](https://github.com/WalletConnect/walletconnect-monorepo/commit/499fb784d311fa4de9ed3cdfd21c9c4e43040e01), [`83ba7d4`](https://github.com/WalletConnect/walletconnect-monorepo/commit/83ba7d4003911bdfa25b41f17ea13f6120d78754), [`a610bfe`](https://github.com/WalletConnect/walletconnect-monorepo/commit/a610bfe31482adfc2596ef0a0f6306cf8060cc87), [`fa9227f`](https://github.com/WalletConnect/walletconnect-monorepo/commit/fa9227f783944dbdaefe6fc03c4de70c2ff9c194), [`f8bfc24`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f8bfc24580bf7fe2047ba480885c79f76106c055)]:
  - @walletconnect/core@2.24.0
  - @walletconnect/utils@2.24.0
  - @walletconnect/types@2.24.0

## 2.23.10

### Patch Changes

- [#7252](https://github.com/WalletConnect/walletconnect-monorepo/pull/7252) [`cd32ff1`](https://github.com/WalletConnect/walletconnect-monorepo/commit/cd32ff1ebccc6a186ca5890827ab96a0552f9c58) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Add TVF extraction for Canton's `canton_prepareSignExecute`.

- [#7253](https://github.com/WalletConnect/walletconnect-monorepo/pull/7253) [`63ff999`](https://github.com/WalletConnect/walletconnect-monorepo/commit/63ff999cb096f77bb9ea9ae940cbf5dd2d7a0b6d) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Deprecate the `authenticate` method on Sign Client. It is marked `@deprecated` in the type definitions and logs a runtime warning when called. Use `connect()`'s `authentication` parameter instead to establish an authenticated session.

- [#7255](https://github.com/WalletConnect/walletconnect-monorepo/pull/7255) [`3233b47`](https://github.com/WalletConnect/walletconnect-monorepo/commit/3233b479fdd9864c60a4ed21c782a7e9194e581e) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Reject plaintext TYPE_2 envelopes delivered over the relay transport. TYPE_2 payloads are now only handled in link mode in the sign engine (`onRelayMessage`) and pairing (`registerRelayerEvents`) relay handlers.

- [#7254](https://github.com/WalletConnect/walletconnect-monorepo/pull/7254) [`4af4524`](https://github.com/WalletConnect/walletconnect-monorepo/commit/4af452446a5e83a465c76a5075d9db0b086e6851) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Enforce controller authorization on session update. Incoming `wc_sessionUpdate` requests are now rejected (`UNAUTHORIZED_UPDATE_REQUEST`) unless the sending peer is the session controller, and the public `update()` method now throws when called by a non-controller. This prevents a non-controller peer (e.g. a dApp using a custom SDK) from mutating a session's namespaces.

- Updated dependencies [[`cd32ff1`](https://github.com/WalletConnect/walletconnect-monorepo/commit/cd32ff1ebccc6a186ca5890827ab96a0552f9c58), [`63ff999`](https://github.com/WalletConnect/walletconnect-monorepo/commit/63ff999cb096f77bb9ea9ae940cbf5dd2d7a0b6d), [`3233b47`](https://github.com/WalletConnect/walletconnect-monorepo/commit/3233b479fdd9864c60a4ed21c782a7e9194e581e), [`3ea740e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/3ea740ed9b8abd0e6724f409b025a0c926a75106), [`da98172`](https://github.com/WalletConnect/walletconnect-monorepo/commit/da98172e1478620d4f8c9e8f833a8ad13520bfeb)]:
  - @walletconnect/utils@2.23.10
  - @walletconnect/types@2.23.10
  - @walletconnect/core@2.23.10

## 2.23.9

### Patch Changes

- [#7201](https://github.com/WalletConnect/walletconnect-monorepo/pull/7201) [`6e4a34d`](https://github.com/WalletConnect/walletconnect-monorepo/commit/6e4a34d37bf28e96aa65737508f63da701b11969) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - fix: clean up orphaned subscriber topics to prevent indefinite persistence
  - Fix `onSessionSettleResponse` error path to fully clean up session topic (unsubscribe, delete keys, remove expiry)
  - Fix `proposalExpireHandler` to unsubscribe session topic when proposal expires after wallet approval
  - Fix `authenticate()` to unsubscribe previous auth response topic before subscribing to a new one
  - Add heartbeat-based reconciliation that removes subscriber topics not associated with any active session, pairing, or pending session

- Updated dependencies [[`431e43b`](https://github.com/WalletConnect/walletconnect-monorepo/commit/431e43b6f49139b6151e712bc40b518bc74a6123), [`bb4869f`](https://github.com/WalletConnect/walletconnect-monorepo/commit/bb4869f44f493973cef190c4100d28b321284e03), [`ed0fa42`](https://github.com/WalletConnect/walletconnect-monorepo/commit/ed0fa424f86a0a36fe6235bb4535b92c36ca94bd)]:
  - @walletconnect/core@2.23.9
  - @walletconnect/utils@2.23.9
  - @walletconnect/types@2.23.9

## 2.23.8

### Patch Changes

- Updated dependencies []:
  - @walletconnect/utils@2.23.8
  - @walletconnect/core@2.23.8
  - @walletconnect/types@2.23.8

## 2.23.7

### Patch Changes

- [#7172](https://github.com/WalletConnect/walletconnect-monorepo/pull/7172) [`a09c7fe`](https://github.com/WalletConnect/walletconnect-monorepo/commit/a09c7fe4a89d7eb5d6376fb67cc096f72739a4cc) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Updated the default session request expiry to 15 minutes

- Updated dependencies [[`0b699db`](https://github.com/WalletConnect/walletconnect-monorepo/commit/0b699db1d3a0eb760f1599df7c9074f136329088)]:
  - @walletconnect/utils@2.23.7
  - @walletconnect/core@2.23.7
  - @walletconnect/types@2.23.7

## 2.23.6

### Patch Changes

- Updated dependencies []:
  - @walletconnect/utils@2.23.6
  - @walletconnect/core@2.23.6
  - @walletconnect/types@2.23.6

## 2.23.5

### Patch Changes

- Updated dependencies [[`ceecb3b`](https://github.com/WalletConnect/walletconnect-monorepo/commit/ceecb3b9480357dc32ddb071a864290de6cd645b), [`737c6d4`](https://github.com/WalletConnect/walletconnect-monorepo/commit/737c6d4a3c1afcc1de037325e1c45575ddb9414f)]:
  - @walletconnect/core@2.23.5
  - @walletconnect/utils@2.23.5
  - @walletconnect/types@2.23.5

## 2.23.4

### Patch Changes

- Updated dependencies []:
  - @walletconnect/utils@2.23.4
  - @walletconnect/core@2.23.4
  - @walletconnect/types@2.23.4

## 2.23.3

### Patch Changes

- Updated dependencies [[`f0a791b`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f0a791bde68af920e31f07ad15e5510d0c272889)]:
  - @walletconnect/core@2.23.3
  - @walletconnect/utils@2.23.3
  - @walletconnect/types@2.23.3

## 2.23.2

### Patch Changes

- [#7113](https://github.com/WalletConnect/walletconnect-monorepo/pull/7113) [`b88b8d9`](https://github.com/WalletConnect/walletconnect-monorepo/commit/b88b8d969a6418976e9b8ea5c6841133ac47d108) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - chore: update @walletconnect/logger to 3.0.2

  Updates logger to v3.0.2 which fixes server-side log filtering. The fix ensures `generateServerLogger` uses the `browser.write` option so logs are properly filtered by the configured log level.

- Updated dependencies [[`b88b8d9`](https://github.com/WalletConnect/walletconnect-monorepo/commit/b88b8d969a6418976e9b8ea5c6841133ac47d108)]:
  - @walletconnect/core@2.23.2
  - @walletconnect/types@2.23.2
  - @walletconnect/utils@2.23.2

## 2.23.1

### Patch Changes

- [#7085](https://github.com/WalletConnect/walletconnect-monorepo/pull/7085) [`41c8ebd`](https://github.com/WalletConnect/walletconnect-monorepo/commit/41c8ebd19739aa8a346a7c054a75320243860a77) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Updated `@walletconnect/logger` to `3.0.1`

- Updated dependencies [[`41c8ebd`](https://github.com/WalletConnect/walletconnect-monorepo/commit/41c8ebd19739aa8a346a7c054a75320243860a77)]:
  - @walletconnect/types@2.23.1
  - @walletconnect/utils@2.23.1
  - @walletconnect/core@2.23.1

## 2.23.0

### Minor Changes

- [#6956](https://github.com/WalletConnect/walletconnect-monorepo/pull/6956) [`1cd5151`](https://github.com/WalletConnect/walletconnect-monorepo/commit/1cd5151d90e58c89d70acc1bc3d9d55b9442b68b) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Implemented non evm 1 Click Auth

### Patch Changes

- [#7015](https://github.com/WalletConnect/walletconnect-monorepo/pull/7015) [`83cfa07`](https://github.com/WalletConnect/walletconnect-monorepo/commit/83cfa07c27c80cdb78ec389dd99e12f70ca8a674) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Removed redundant sign-client to sign-client ACK when session disconnect request is received

- [#7007](https://github.com/WalletConnect/walletconnect-monorepo/pull/7007) [`793bfe8`](https://github.com/WalletConnect/walletconnect-monorepo/commit/793bfe86780e08bd58848077e47786befbf93184) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Updated `Appkit` to `1.8.11` in `ethereum-provider`

- Updated dependencies [[`1cd5151`](https://github.com/WalletConnect/walletconnect-monorepo/commit/1cd5151d90e58c89d70acc1bc3d9d55b9442b68b), [`83cfa07`](https://github.com/WalletConnect/walletconnect-monorepo/commit/83cfa07c27c80cdb78ec389dd99e12f70ca8a674), [`793bfe8`](https://github.com/WalletConnect/walletconnect-monorepo/commit/793bfe86780e08bd58848077e47786befbf93184)]:
  - @walletconnect/types@2.23.0
  - @walletconnect/utils@2.23.0
  - @walletconnect/core@2.23.0

## 2.22.4

### Patch Changes

- [#6996](https://github.com/WalletConnect/walletconnect-monorepo/pull/6996) [`9c879ea`](https://github.com/WalletConnect/walletconnect-monorepo/commit/9c879ea935ed2f99c5a01ff3476c7d697677672b) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - fix: solved react-native-compat file imports

- Updated dependencies [[`9c879ea`](https://github.com/WalletConnect/walletconnect-monorepo/commit/9c879ea935ed2f99c5a01ff3476c7d697677672b)]:
  - @walletconnect/core@2.22.4
  - @walletconnect/types@2.22.4
  - @walletconnect/utils@2.22.4

## 2.22.3

### Patch Changes

- [#6988](https://github.com/WalletConnect/walletconnect-monorepo/pull/6988) [`b8b7b2e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/b8b7b2e8307e83b770e4037ad7c85995595a4d29) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Sets file extensions on all imports/exports

- [#6982](https://github.com/WalletConnect/walletconnect-monorepo/pull/6982) [`a4f5f76`](https://github.com/WalletConnect/walletconnect-monorepo/commit/a4f5f76e44d3b3d3504793c8570f3d014afacd85) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Updated `@walletconnect/logger` to `3.0.0`

- Updated dependencies [[`b8b7b2e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/b8b7b2e8307e83b770e4037ad7c85995595a4d29), [`a4f5f76`](https://github.com/WalletConnect/walletconnect-monorepo/commit/a4f5f76e44d3b3d3504793c8570f3d014afacd85)]:
  - @walletconnect/types@2.22.3
  - @walletconnect/utils@2.22.3
  - @walletconnect/core@2.22.3

## 2.22.2

### Patch Changes

- [#6976](https://github.com/WalletConnect/walletconnect-monorepo/pull/6976) [`9d00e00`](https://github.com/WalletConnect/walletconnect-monorepo/commit/9d00e0014d4facf2defb25dd56136ca7906c0de5) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Fixed a bug in `universal-provider` where `logger` wasn't imported correctly due to esm/cjs mismatch in some environments

- Updated dependencies [[`9d00e00`](https://github.com/WalletConnect/walletconnect-monorepo/commit/9d00e0014d4facf2defb25dd56136ca7906c0de5)]:
  - @walletconnect/core@2.22.2
  - @walletconnect/types@2.22.2
  - @walletconnect/utils@2.22.2

## 2.22.1

### Patch Changes

- [#6974](https://github.com/WalletConnect/walletconnect-monorepo/pull/6974) [`a1abfdc`](https://github.com/WalletConnect/walletconnect-monorepo/commit/a1abfdc9f71f77ec114fc8c3ba68649d74167faf) Thanks [@svenvoskamp](https://github.com/svenvoskamp)! - Add enableMobileFullScreen to EthereumProviderOptions and feed to AppKit

- Updated dependencies [[`a1abfdc`](https://github.com/WalletConnect/walletconnect-monorepo/commit/a1abfdc9f71f77ec114fc8c3ba68649d74167faf)]:
  - @walletconnect/core@2.22.1
  - @walletconnect/types@2.22.1
  - @walletconnect/utils@2.22.1

## 2.22.0

### Minor Changes

- [#6941](https://github.com/WalletConnect/walletconnect-monorepo/pull/6941) [`aa2399e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/aa2399ead2e6b91da25adb79cb44472dadccd791) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Validates response topic when responding to a session request

### Patch Changes

- [#6973](https://github.com/WalletConnect/walletconnect-monorepo/pull/6973) [`bc03edf`](https://github.com/WalletConnect/walletconnect-monorepo/commit/bc03edf498d3f413e29b69a9ace6fe6225919762) Thanks [@svenvoskamp](https://github.com/svenvoskamp)! - Upgrade "@reown/appkit" to 1.8.9

- Updated dependencies [[`bc03edf`](https://github.com/WalletConnect/walletconnect-monorepo/commit/bc03edf498d3f413e29b69a9ace6fe6225919762), [`aa2399e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/aa2399ead2e6b91da25adb79cb44472dadccd791)]:
  - @walletconnect/core@2.22.0
  - @walletconnect/types@2.22.0
  - @walletconnect/utils@2.22.0

## 2.21.10

### Patch Changes

- [#6926](https://github.com/WalletConnect/walletconnect-monorepo/pull/6926) [`df6a83d04b075fdd075317becb1c274b82cf7fba`](https://github.com/WalletConnect/walletconnect-monorepo/commit/df6a83d04b075fdd075317becb1c274b82cf7fba) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - Replaced `viem` with `ox`

- Updated dependencies [[`df6a83d04b075fdd075317becb1c274b82cf7fba`](https://github.com/WalletConnect/walletconnect-monorepo/commit/df6a83d04b075fdd075317becb1c274b82cf7fba)]:
  - @walletconnect/utils@2.21.10
  - @walletconnect/core@2.21.10
  - @walletconnect/types@2.21.10

## 2.21.9

### Patch Changes

- [#6857](https://github.com/WalletConnect/walletconnect-monorepo/pull/6857) [`74c47effb85faf95bbf1c9e55caf4df1e33e09ea`](https://github.com/WalletConnect/walletconnect-monorepo/commit/74c47effb85faf95bbf1c9e55caf4df1e33e09ea) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Refactored `universal-provider` to use the `generic` sub provider for any chain that doesn't require custom handling

- [#6908](https://github.com/WalletConnect/walletconnect-monorepo/pull/6908) [`a17c5add47533dbb571e600ced363febe1e591b1`](https://github.com/WalletConnect/walletconnect-monorepo/commit/a17c5add47533dbb571e600ced363febe1e591b1) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Flattens TVF params instead of nesting them

- [#6866](https://github.com/WalletConnect/walletconnect-monorepo/pull/6866) [`03301881b4081d3995512ff67afbae30db38f426`](https://github.com/WalletConnect/walletconnect-monorepo/commit/03301881b4081d3995512ff67afbae30db38f426) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Fixes redundant `accountsChanged` emit due to incorrect if statement

- [#6867](https://github.com/WalletConnect/walletconnect-monorepo/pull/6867) [`af55c568ad86080629a0f1d14a2983431c77d62e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/af55c568ad86080629a0f1d14a2983431c77d62e) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Updated the `license` of the `walletconnect-monorepo` repository

- [#6876](https://github.com/WalletConnect/walletconnect-monorepo/pull/6876) [`f01ca30ec0004cb52c0cc26f3b019c56a554f61f`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f01ca30ec0004cb52c0cc26f3b019c56a554f61f) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Implemented `wallet_sendCalls` TVF

- Updated dependencies [[`74c47effb85faf95bbf1c9e55caf4df1e33e09ea`](https://github.com/WalletConnect/walletconnect-monorepo/commit/74c47effb85faf95bbf1c9e55caf4df1e33e09ea), [`a17c5add47533dbb571e600ced363febe1e591b1`](https://github.com/WalletConnect/walletconnect-monorepo/commit/a17c5add47533dbb571e600ced363febe1e591b1), [`03301881b4081d3995512ff67afbae30db38f426`](https://github.com/WalletConnect/walletconnect-monorepo/commit/03301881b4081d3995512ff67afbae30db38f426), [`af55c568ad86080629a0f1d14a2983431c77d62e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/af55c568ad86080629a0f1d14a2983431c77d62e), [`f01ca30ec0004cb52c0cc26f3b019c56a554f61f`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f01ca30ec0004cb52c0cc26f3b019c56a554f61f)]:
  - @walletconnect/types@2.21.9
  - @walletconnect/utils@2.21.9
  - @walletconnect/core@2.21.9

## 2.21.8

### Patch Changes

- [#6815](https://github.com/WalletConnect/walletconnect-monorepo/pull/6815) [`9225650cd2ee32e5e02495ad18eafd4354950e0c`](https://github.com/WalletConnect/walletconnect-monorepo/commit/9225650cd2ee32e5e02495ad18eafd4354950e0c) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Implemented 5792 capabilities fetching and send calls status proxy

- Updated dependencies [[`9225650cd2ee32e5e02495ad18eafd4354950e0c`](https://github.com/WalletConnect/walletconnect-monorepo/commit/9225650cd2ee32e5e02495ad18eafd4354950e0c)]:
  - @walletconnect/core@2.21.8
  - @walletconnect/types@2.21.8
  - @walletconnect/utils@2.21.8

## 2.21.7

### Patch Changes

- [#6842](https://github.com/WalletConnect/walletconnect-monorepo/pull/6842) [`291755eded9168f52f0de7c9608a026fe5ea4887`](https://github.com/WalletConnect/walletconnect-monorepo/commit/291755eded9168f52f0de7c9608a026fe5ea4887) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Added `correlationId` to `wc_proposeSession` and `wc_approveSession`

- Updated dependencies [[`291755eded9168f52f0de7c9608a026fe5ea4887`](https://github.com/WalletConnect/walletconnect-monorepo/commit/291755eded9168f52f0de7c9608a026fe5ea4887)]:
  - @walletconnect/core@2.21.7
  - @walletconnect/types@2.21.7
  - @walletconnect/utils@2.21.7

## 2.21.6

### Patch Changes

- [#6814](https://github.com/WalletConnect/walletconnect-monorepo/pull/6814) [`743fdadd794e31ef3db278836d0e4bbabb3beebb`](https://github.com/WalletConnect/walletconnect-monorepo/commit/743fdadd794e31ef3db278836d0e4bbabb3beebb) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Fixed an unhandled exception when setting default chain of a generic subProvider in `universal-provider`

- [#6647](https://github.com/WalletConnect/walletconnect-monorepo/pull/6647) [`b74edc105d8f2ce31d7b328147c5404042b97517`](https://github.com/WalletConnect/walletconnect-monorepo/commit/b74edc105d8f2ce31d7b328147c5404042b97517) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Implemented new relay methods `wc_proposeSession` and `wc_approveSession`

- [#6813](https://github.com/WalletConnect/walletconnect-monorepo/pull/6813) [`c9a87a87e28ea252dd56a1de61c0dddf1f6d0a08`](https://github.com/WalletConnect/walletconnect-monorepo/commit/c9a87a87e28ea252dd56a1de61c0dddf1f6d0a08) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - No longer awaits `cleanupPendingPairings` when initiating a connection in `universal-provider` to avoid delaying/blocking the pairing flow

- Updated dependencies [[`743fdadd794e31ef3db278836d0e4bbabb3beebb`](https://github.com/WalletConnect/walletconnect-monorepo/commit/743fdadd794e31ef3db278836d0e4bbabb3beebb), [`b74edc105d8f2ce31d7b328147c5404042b97517`](https://github.com/WalletConnect/walletconnect-monorepo/commit/b74edc105d8f2ce31d7b328147c5404042b97517), [`c9a87a87e28ea252dd56a1de61c0dddf1f6d0a08`](https://github.com/WalletConnect/walletconnect-monorepo/commit/c9a87a87e28ea252dd56a1de61c0dddf1f6d0a08)]:
  - @walletconnect/core@2.21.6
  - @walletconnect/types@2.21.6
  - @walletconnect/utils@2.21.6

## 2.21.5

### Patch Changes

- [#6806](https://github.com/WalletConnect/walletconnect-monorepo/pull/6806) [`8dc0a08ffcaeadee11d38a9af131388cdb2c6df0`](https://github.com/WalletConnect/walletconnect-monorepo/commit/8dc0a08ffcaeadee11d38a9af131388cdb2c6df0) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - fixed a bug that caused `universal-provider` to throw unhandled when it tried to create sub provider for a namespace without accounts

- [#6799](https://github.com/WalletConnect/walletconnect-monorepo/pull/6799) [`f32d8fea0a37da7dd54d58da166d133238f7ed93`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f32d8fea0a37da7dd54d58da166d133238f7ed93) Thanks [@arein](https://github.com/arein)! - Updated the `skipped transport open due to no topics` relayer log message level to `info`

- [#6807](https://github.com/WalletConnect/walletconnect-monorepo/pull/6807) [`c3c9bf7b4cc01a4099482648605f4a2278c90441`](https://github.com/WalletConnect/walletconnect-monorepo/commit/c3c9bf7b4cc01a4099482648605f4a2278c90441) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - fixed a bug within `buildApprovedNamespaces` that didn't discard namespace when there were no matching chains or accounts

- Updated dependencies [[`8dc0a08ffcaeadee11d38a9af131388cdb2c6df0`](https://github.com/WalletConnect/walletconnect-monorepo/commit/8dc0a08ffcaeadee11d38a9af131388cdb2c6df0), [`f32d8fea0a37da7dd54d58da166d133238f7ed93`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f32d8fea0a37da7dd54d58da166d133238f7ed93), [`c3c9bf7b4cc01a4099482648605f4a2278c90441`](https://github.com/WalletConnect/walletconnect-monorepo/commit/c3c9bf7b4cc01a4099482648605f4a2278c90441)]:
  - @walletconnect/core@2.21.5
  - @walletconnect/types@2.21.5
  - @walletconnect/utils@2.21.5

## 2.21.4

### Patch Changes

- [#6778](https://github.com/WalletConnect/walletconnect-monorepo/pull/6778) [`664a9d4a6fcd56ed67620081d9c2ebb1a8053433`](https://github.com/WalletConnect/walletconnect-monorepo/commit/664a9d4a6fcd56ed67620081d9c2ebb1a8053433) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Fixed a bug where duplicate session_request was emitted after client restart affecting sign-client instances with disabled session request queue.

- [#6762](https://github.com/WalletConnect/walletconnect-monorepo/pull/6762) [`e608240d51cfe347de69e4c43ca63b2ed8c8101f`](https://github.com/WalletConnect/walletconnect-monorepo/commit/e608240d51cfe347de69e4c43ca63b2ed8c8101f) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Implemented the new 5792 handling in universal-provider according to ChainAgnostic/namespaces#139

- Updated dependencies [[`664a9d4a6fcd56ed67620081d9c2ebb1a8053433`](https://github.com/WalletConnect/walletconnect-monorepo/commit/664a9d4a6fcd56ed67620081d9c2ebb1a8053433), [`e608240d51cfe347de69e4c43ca63b2ed8c8101f`](https://github.com/WalletConnect/walletconnect-monorepo/commit/e608240d51cfe347de69e4c43ca63b2ed8c8101f)]:
  - @walletconnect/types@2.21.4
  - @walletconnect/utils@2.21.4
  - @walletconnect/core@2.21.4

## 2.21.3

### Patch Changes

- [#6759](https://github.com/WalletConnect/walletconnect-monorepo/pull/6759) [`5b7e95a02b7471cad07a18acff44c4198d9d0cfd`](https://github.com/WalletConnect/walletconnect-monorepo/commit/5b7e95a02b7471cad07a18acff44c4198d9d0cfd) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Relayer init no longer awaits transportOpen

- [#6743](https://github.com/WalletConnect/walletconnect-monorepo/pull/6743) [`f482c9105a12136f79eab3c730feada9c326f1bf`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f482c9105a12136f79eab3c730feada9c326f1bf) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Fixed a bug where reusing pairing URI second time was not providing correct verify context in session_proposal

- [#6738](https://github.com/WalletConnect/walletconnect-monorepo/pull/6738) [`8b6e3c0d187e2f47876bb81d7094fc7794b90e4e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/8b6e3c0d187e2f47876bb81d7094fc7794b90e4e) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - deletes expirer entry after the wallet responds to a session proposal

- [#6746](https://github.com/WalletConnect/walletconnect-monorepo/pull/6746) [`f011c4ae16fa41a4bf17c532da79e17e841ab573`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f011c4ae16fa41a4bf17c532da79e17e841ab573) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Fixed a bug in the 1271 signature validator that was causing multi sig to fail due to hardcoded signature length

- Updated dependencies [[`5b7e95a02b7471cad07a18acff44c4198d9d0cfd`](https://github.com/WalletConnect/walletconnect-monorepo/commit/5b7e95a02b7471cad07a18acff44c4198d9d0cfd), [`f482c9105a12136f79eab3c730feada9c326f1bf`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f482c9105a12136f79eab3c730feada9c326f1bf), [`8b6e3c0d187e2f47876bb81d7094fc7794b90e4e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/8b6e3c0d187e2f47876bb81d7094fc7794b90e4e), [`f011c4ae16fa41a4bf17c532da79e17e841ab573`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f011c4ae16fa41a4bf17c532da79e17e841ab573)]:
  - @walletconnect/core@2.21.3
  - @walletconnect/types@2.21.3
  - @walletconnect/utils@2.21.3

## 2.21.2

### Patch Changes

- [#6678](https://github.com/WalletConnect/walletconnect-monorepo/pull/6678) [`d6eda498d24afb650e49df32f717b1d0db863753`](https://github.com/WalletConnect/walletconnect-monorepo/commit/d6eda498d24afb650e49df32f717b1d0db863753) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Extended TVF to cover more chains

- Updated dependencies [[`d6eda498d24afb650e49df32f717b1d0db863753`](https://github.com/WalletConnect/walletconnect-monorepo/commit/d6eda498d24afb650e49df32f717b1d0db863753)]:
  - @walletconnect/utils@2.21.2
  - @walletconnect/core@2.21.2
  - @walletconnect/types@2.21.2

## 2.21.1

### Patch Changes

- [#6680](https://github.com/WalletConnect/walletconnect-monorepo/pull/6680) [`fd9386811ea91ee7ee9fd8a333024f980c6c0b41`](https://github.com/WalletConnect/walletconnect-monorepo/commit/fd9386811ea91ee7ee9fd8a333024f980c6c0b41) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - updated `@reown/appkit` version to `1.7.8` in `@walletconnect/ethereum-provider`

- Updated dependencies [[`fd9386811ea91ee7ee9fd8a333024f980c6c0b41`](https://github.com/WalletConnect/walletconnect-monorepo/commit/fd9386811ea91ee7ee9fd8a333024f980c6c0b41)]:
  - @walletconnect/core@2.21.1
  - @walletconnect/types@2.21.1
  - @walletconnect/utils@2.21.1

## 2.21.0

### Minor Changes

- [#6667](https://github.com/WalletConnect/walletconnect-monorepo/pull/6667) [`cf81bfa705bc91084fefba51f53bfa0f009b9649`](https://github.com/WalletConnect/walletconnect-monorepo/commit/cf81bfa705bc91084fefba51f53bfa0f009b9649) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Deprecating `requiredNamespaces`. If the `requiredNamespaces` are used, the values are automatically assigned to `optionalNamespaces` instead.

### Patch Changes

- [#6668](https://github.com/WalletConnect/walletconnect-monorepo/pull/6668) [`d51e82482246cf37781c4ffd72fb306fa33c433a`](https://github.com/WalletConnect/walletconnect-monorepo/commit/d51e82482246cf37781c4ffd72fb306fa33c433a) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - the wallet_getCapabilities cache in universal-provider now takes the chainIds as well as the address to decide if the request should be sent to the wallet

- Updated dependencies [[`d51e82482246cf37781c4ffd72fb306fa33c433a`](https://github.com/WalletConnect/walletconnect-monorepo/commit/d51e82482246cf37781c4ffd72fb306fa33c433a), [`cf81bfa705bc91084fefba51f53bfa0f009b9649`](https://github.com/WalletConnect/walletconnect-monorepo/commit/cf81bfa705bc91084fefba51f53bfa0f009b9649)]:
  - @walletconnect/core@2.21.0
  - @walletconnect/types@2.21.0
  - @walletconnect/utils@2.21.0

## 2.20.3

### Patch Changes

- [#6302](https://github.com/WalletConnect/walletconnect-monorepo/pull/6302) [`2d9648ab4d3892a4903ceec52472420b3009f3c7`](https://github.com/WalletConnect/walletconnect-monorepo/commit/2d9648ab4d3892a4903ceec52472420b3009f3c7) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Added new dedicated build of `ethereum-provider` for `react-native` that doesn't try to import `Appkit`

- [#6304](https://github.com/WalletConnect/walletconnect-monorepo/pull/6304) [`b566edcc1448b31c2ab8fa469e8a19c976ce74f8`](https://github.com/WalletConnect/walletconnect-monorepo/commit/b566edcc1448b31c2ab8fa469e8a19c976ce74f8) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Added new dedicated build of `ethereum-provider` for `react-native` that doesn't try to import `Appkit`

- Updated dependencies [[`2d9648ab4d3892a4903ceec52472420b3009f3c7`](https://github.com/WalletConnect/walletconnect-monorepo/commit/2d9648ab4d3892a4903ceec52472420b3009f3c7), [`9c58e1e8d62e55ba22b8b1924a8128e9358a1195`](https://github.com/WalletConnect/walletconnect-monorepo/commit/9c58e1e8d62e55ba22b8b1924a8128e9358a1195), [`b566edcc1448b31c2ab8fa469e8a19c976ce74f8`](https://github.com/WalletConnect/walletconnect-monorepo/commit/b566edcc1448b31c2ab8fa469e8a19c976ce74f8)]:
  - @walletconnect/utils@2.20.3
  - @walletconnect/core@2.20.3
  - @walletconnect/types@2.20.3

## 2.20.2

### Patch Changes

- [#6279](https://github.com/WalletConnect/walletconnect-monorepo/pull/6279) [`f2847e2511243846a422ec0495f9d56a88376a1c`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f2847e2511243846a422ec0495f9d56a88376a1c) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - fixed auto bumping relayer version on release

- [#6282](https://github.com/WalletConnect/walletconnect-monorepo/pull/6282) [`060eb7cc8d9d03c224a0dc29c9ce71d15763d544`](https://github.com/WalletConnect/walletconnect-monorepo/commit/060eb7cc8d9d03c224a0dc29c9ce71d15763d544) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - fixed changeset release script

- Updated dependencies [[`f2847e2511243846a422ec0495f9d56a88376a1c`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f2847e2511243846a422ec0495f9d56a88376a1c), [`060eb7cc8d9d03c224a0dc29c9ce71d15763d544`](https://github.com/WalletConnect/walletconnect-monorepo/commit/060eb7cc8d9d03c224a0dc29c9ce71d15763d544)]:
  - @walletconnect/core@2.20.2
  - @walletconnect/types@2.20.2
  - @walletconnect/utils@2.20.2

## 2.20.1

### Patch Changes

- [#6277](https://github.com/WalletConnect/walletconnect-monorepo/pull/6277) [`baac2ac8ff62d1e98596440dd86bcefadf771b4d`](https://github.com/WalletConnect/walletconnect-monorepo/commit/baac2ac8ff62d1e98596440dd86bcefadf771b4d) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - fixed a bug where calling `subscriber.onDisable` multiple times was overriding the `cached` subscriptions with an empty array

- [#6275](https://github.com/WalletConnect/walletconnect-monorepo/pull/6275) [`c1d656f4bbbec09914ecbc9af959f5933ae6f292`](https://github.com/WalletConnect/walletconnect-monorepo/commit/c1d656f4bbbec09914ecbc9af959f5933ae6f292) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - fixes a race condition in the `relayer` where `toEstablishConnection` could trigger new ws connection even though one already exists and enter into a loop

- Updated dependencies [[`baac2ac8ff62d1e98596440dd86bcefadf771b4d`](https://github.com/WalletConnect/walletconnect-monorepo/commit/baac2ac8ff62d1e98596440dd86bcefadf771b4d), [`c1d656f4bbbec09914ecbc9af959f5933ae6f292`](https://github.com/WalletConnect/walletconnect-monorepo/commit/c1d656f4bbbec09914ecbc9af959f5933ae6f292)]:
  - @walletconnect/core@2.20.1
  - @walletconnect/types@2.20.1
  - @walletconnect/utils@2.20.1

## 2.20.0

### Patch Changes

- Updated dependencies []:
  - @walletconnect/utils@2.20.0
  - @walletconnect/core@2.20.0
  - @walletconnect/types@2.20.0

## 2.19.4

### Patch Changes

- Updated dependencies []:
  - @walletconnect/utils@2.19.4
  - @walletconnect/core@2.19.4
  - @walletconnect/types@2.19.4

## 2.19.3

### Patch Changes

- Updated dependencies []:
  - @walletconnect/utils@2.19.3
  - @walletconnect/core@2.19.3
  - @walletconnect/types@2.19.3
