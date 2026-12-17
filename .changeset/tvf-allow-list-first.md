---
"@walletconnect/sign-client": patch
---

Report a string result as a TVF tx hash only for methods in `TVF_METHODS` and for signing methods, such as `personal_sign` or `eth_signTypedData_v4`. A string result of any other method, such as an address, was published to the relay as a tx hash, outside the encrypted payload.
