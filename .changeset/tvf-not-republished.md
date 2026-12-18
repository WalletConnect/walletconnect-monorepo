---
"@walletconnect/sign-client": patch
---

Stop publishing the TVF data of a session request response again with a later error response. `sendResult` wrote it to the shared publish options, and `sendError` published with the same object.
