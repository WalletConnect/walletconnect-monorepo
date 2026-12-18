---
"@walletconnect/types": minor
"@walletconnect/utils": minor
---

Added `verifyRelayDeliverySignature`, which checks the relay's signature over a delivered message against the relay keys its caller trusts and returns the key id with a result from `RELAY_DELIVERY_SIGNATURE_VALIDATION` (`VALID`, `INVALID` or `UNKNOWN`), and the `RelayerTypes.RelaySignature` type.
