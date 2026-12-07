---
"@walletconnect/universal-provider": minor
"@walletconnect/ethereum-provider": minor
---

Verify v4: `UniversalProvider.init` and `EthereumProvider.init` take `appSignature: { callback }` and pass it to `SignClient.init`, so apps can sign their proposal and requests without building their own `SignClient`. Ignored when `client` is provided: set it on that client instead. They also take `tagCheck` (`"off"`, `"observe"` or `"enforce"`), passed to `SignClient.init` the same way.
