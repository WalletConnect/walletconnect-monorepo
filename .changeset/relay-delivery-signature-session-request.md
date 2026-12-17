---
"@walletconnect/sign-client": minor
"@walletconnect/types": minor
---

A signed `session_request` carries the relay's delivery signature as `relaySignature` (`token`, `message`, `publishedAt`, and `tag` and `attestation` when delivered), also kept on the pending request. The SDK does not verify it: only a `VALID` result from `verifyRelayDeliverySignature`, called with relay keys the app trusts, proves one of those keys signed that delivery; `UNKNOWN`, `INVALID` and a missing `relaySignature` prove nothing. `VALID` says the relay delivered the envelope, not who wrote the request.
