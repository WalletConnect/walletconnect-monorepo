# Changelog

## 1.1.4

### Patch Changes

- [#7427](https://github.com/WalletConnect/walletconnect-monorepo/pull/7427) [`289fbb5`](https://github.com/WalletConnect/walletconnect-monorepo/commit/289fbb554f15d246426f2eef63a73012c8c4fc83) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - Fix WASM Pay module initialization in browsers without a global Buffer polyfill.

- [#7415](https://github.com/WalletConnect/walletconnect-monorepo/pull/7415) [`7497bd1`](https://github.com/WalletConnect/walletconnect-monorepo/commit/7497bd1f5f1ce8342320928219387197a7e61ee1) Thanks [@ignaciosantise](https://github.com/ignaciosantise)! - Add a React Native build that leaves out the WASM provider. React Native bundles no longer load the WebAssembly binary, the wasm-bindgen glue or `brotli`, which fixes the `Failed to construct 'TextDecoder'` crash at import time on bare React Native (Hermes). Browser and Node.js keep using the WASM provider; the public API is unchanged.

- Updated dependencies [[`e8d2cf4`](https://github.com/WalletConnect/walletconnect-monorepo/commit/e8d2cf4d59c5e5e856cdf9879ddd57966250f311)]:
  - @walletconnect/utils@2.27.0

## 1.1.3

### Patch Changes

- Updated dependencies []:
  - @walletconnect/utils@2.26.2

## 1.1.2

### Patch Changes

- Updated dependencies [[`ade4b95`](https://github.com/WalletConnect/walletconnect-monorepo/commit/ade4b95a26963572b3fd88b2eb9e0c7c21d721cf), [`d3da6ff`](https://github.com/WalletConnect/walletconnect-monorepo/commit/d3da6ff2d5929e40d520553c42fa3a17ef612cd8), [`11700eb`](https://github.com/WalletConnect/walletconnect-monorepo/commit/11700ebf6424e4402bdfd268ba7102e34ead5326)]:
  - @walletconnect/utils@2.26.1

## 1.1.1

### Patch Changes

- Updated dependencies [[`c247899`](https://github.com/WalletConnect/walletconnect-monorepo/commit/c247899075d017d1463f86adfebd9694b51f8ef8)]:
  - @walletconnect/utils@2.26.0

## 1.1.0

### Minor Changes

- [#7344](https://github.com/WalletConnect/walletconnect-monorepo/pull/7344) [`579b882`](https://github.com/WalletConnect/walletconnect-monorepo/commit/579b882e14cefefa91513cc03b2db0413357129c) Thanks [@jakubuid](https://github.com/jakubuid)! - WalletConnect Pay: `confirmPayment` now takes `data`, whose elements may be plain signature strings or JSON objects/arrays (e.g. TRON's `{raw_data_hex, signature}` confirm payload), forwarded to the gateway as JSON. `signatures` is deprecated and used as a fallback when `data` is omitted. Bumps yttrium to 0.10.59 (WASM blob + iOS YttriumWrapper) and 0.10.60 (Android yttrium-wcpay).

### Patch Changes

- Updated dependencies [[`44395d0`](https://github.com/WalletConnect/walletconnect-monorepo/commit/44395d007904ffe5264a9b2247548028ebd1f824), [`896c6b0`](https://github.com/WalletConnect/walletconnect-monorepo/commit/896c6b01bf8ea0a80dbd44b3fcd0124b6f1fca49)]:
  - @walletconnect/utils@2.25.0

## 1.0.10

### Patch Changes

- [#7304](https://github.com/WalletConnect/walletconnect-monorepo/pull/7304) [`83ba7d4`](https://github.com/WalletConnect/walletconnect-monorepo/commit/83ba7d4003911bdfa25b41f17ea13f6120d78754) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Remove unused declared dependencies (`@walletconnect/safe-json` from utils, `@walletconnect/types` from pay, `@walletconnect/core` and `@walletconnect/jsonrpc-provider` from pos-client, `events` from react-native-compat, `uint8arrays` from signer-connection, `@walletconnect/jsonrpc-provider`, `@walletconnect/jsonrpc-utils` and `@walletconnect/sign-client` from ethereum-provider). No runtime changes.

- Updated dependencies [[`83ba7d4`](https://github.com/WalletConnect/walletconnect-monorepo/commit/83ba7d4003911bdfa25b41f17ea13f6120d78754), [`a610bfe`](https://github.com/WalletConnect/walletconnect-monorepo/commit/a610bfe31482adfc2596ef0a0f6306cf8060cc87), [`fa9227f`](https://github.com/WalletConnect/walletconnect-monorepo/commit/fa9227f783944dbdaefe6fc03c4de70c2ff9c194), [`f8bfc24`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f8bfc24580bf7fe2047ba480885c79f76106c055)]:
  - @walletconnect/utils@2.24.0

## 1.0.9

### Patch Changes

- [#7250](https://github.com/WalletConnect/walletconnect-monorepo/pull/7250) [`fcaaf3f`](https://github.com/WalletConnect/walletconnect-monorepo/commit/fcaaf3f1bd4e8719f5f0252f9484da3e9664cf59) Thanks [@github-actions](https://github.com/apps/github-actions)! - chore: update Pay WASM to 0.10.57

- Updated dependencies [[`cd32ff1`](https://github.com/WalletConnect/walletconnect-monorepo/commit/cd32ff1ebccc6a186ca5890827ab96a0552f9c58), [`63ff999`](https://github.com/WalletConnect/walletconnect-monorepo/commit/63ff999cb096f77bb9ea9ae940cbf5dd2d7a0b6d), [`3ea740e`](https://github.com/WalletConnect/walletconnect-monorepo/commit/3ea740ed9b8abd0e6724f409b025a0c926a75106)]:
  - @walletconnect/utils@2.23.10
  - @walletconnect/types@2.23.10

## 1.0.8

### Patch Changes

- Updated dependencies [[`bb4869f`](https://github.com/WalletConnect/walletconnect-monorepo/commit/bb4869f44f493973cef190c4100d28b321284e03)]:
  - @walletconnect/utils@2.23.9
  - @walletconnect/types@2.23.9

## 1.0.7

### Patch Changes

- [#7190](https://github.com/WalletConnect/walletconnect-monorepo/pull/7190) [`98f5ed7`](https://github.com/WalletConnect/walletconnect-monorepo/commit/98f5ed7c3ee982849d1aa23071920e936260a684) Thanks [@github-actions](https://github.com/apps/github-actions)! - chore: update Pay WASM to 0.10.50

- Updated dependencies []:
  - @walletconnect/utils@2.23.8
  - @walletconnect/types@2.23.8

## 1.0.6

### Patch Changes

- Updated dependencies [[`0b699db`](https://github.com/WalletConnect/walletconnect-monorepo/commit/0b699db1d3a0eb760f1599df7c9074f136329088)]:
  - @walletconnect/utils@2.23.7
  - @walletconnect/types@2.23.7

## 1.0.5

### Patch Changes

- [#7168](https://github.com/WalletConnect/walletconnect-monorepo/pull/7168) [`2c07ac4`](https://github.com/WalletConnect/walletconnect-monorepo/commit/2c07ac4cafc4bb2905df2eb7d4d1cfdd07350a7f) Thanks [@github-actions](https://github.com/apps/github-actions)! - chore: update Pay WASM to 0.10.40

- Updated dependencies []:
  - @walletconnect/utils@2.23.6
  - @walletconnect/types@2.23.6

## 1.0.4

### Patch Changes

- [#7166](https://github.com/WalletConnect/walletconnect-monorepo/pull/7166) [`9567ffd`](https://github.com/WalletConnect/walletconnect-monorepo/commit/9567ffd39b3806f2e04bce1c35b5d634f09d2cf7) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - fix: lazy TextDecoder/TextEncoder initialization in WASM provider for React Native debug builds

## 1.0.3

### Patch Changes

- [#7165](https://github.com/WalletConnect/walletconnect-monorepo/pull/7165) [`f1674f2`](https://github.com/WalletConnect/walletconnect-monorepo/commit/f1674f2bfbeb55845ad7786b031a95c2ff8cc844) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - fix: sync pay API types with yttrium crate

- [#7162](https://github.com/WalletConnect/walletconnect-monorepo/pull/7162) [`ee36e4a`](https://github.com/WalletConnect/walletconnect-monorepo/commit/ee36e4abf66be7874e9e4120fb310e3b87ad978c) Thanks [@github-actions](https://github.com/apps/github-actions)! - chore: update Pay WASM to 0.10.37

- Updated dependencies [[`737c6d4`](https://github.com/WalletConnect/walletconnect-monorepo/commit/737c6d4a3c1afcc1de037325e1c45575ddb9414f)]:
  - @walletconnect/utils@2.23.5
  - @walletconnect/types@2.23.5

## 1.0.2

### Patch Changes

- [#7138](https://github.com/WalletConnect/walletconnect-monorepo/pull/7138) [`2d7ab8c`](https://github.com/WalletConnect/walletconnect-monorepo/commit/2d7ab8cafc47d14f8f8f3beed4b038d46862988d) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - Stable release of `@walletconnect/pay`

- Updated dependencies []:
  - @walletconnect/utils@2.23.4
  - @walletconnect/types@2.23.4

## 1.0.1

### Patch Changes

- [#7126](https://github.com/WalletConnect/walletconnect-monorepo/pull/7126) [`040e37a`](https://github.com/WalletConnect/walletconnect-monorepo/commit/040e37a2c7a7a52192669faae049cf6e2f1faeeb) Thanks [@ganchoradkov](https://github.com/ganchoradkov)! - chore: align dependencies with monorepo versions

- Updated dependencies []:
  - @walletconnect/utils@2.23.3
  - @walletconnect/types@2.23.3

## 1.0.0

### Features

- Initial release of `@walletconnect/pay`
- TypeScript wrapper for WalletConnect Pay native module
- Support for payment options, actions, and confirmation flow
- React Native integration via native uniffi module
