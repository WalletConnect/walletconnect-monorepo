---
"@walletconnect/universal-provider": patch
---

Restore the approved session namespaces when reopening a dApp whose provider namespace cache was never saved. Requests such as `personal_sign` can resume once SignClient has stored the approved session.
