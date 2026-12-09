---
"@walletconnect/sign-client": patch
---

Fixed a `session_request` that was never emitted when it arrived while the previous, already answered request was still being deleted from a slow storage.
