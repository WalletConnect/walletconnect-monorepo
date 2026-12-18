---
"@walletconnect/types": minor
"@walletconnect/utils": minor
---

Add `getTypedDataTvfParams`, which returns the TVF params of a `signTypedData` session request: the EIP-712 digest of the typed data, its verifying contract, and the authorization nonce of an ERC-3009 authorization. Add `getTypedDataIdentifiers`, which it is built on, and the `digests` and `authorizationNonces` fields of `RelayerTypes.ITVF`.
