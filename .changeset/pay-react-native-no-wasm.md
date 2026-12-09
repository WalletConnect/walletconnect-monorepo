---
"@walletconnect/pay": patch
---

Add a React Native build that leaves out the WASM provider. React Native bundles no longer load the WebAssembly binary, the wasm-bindgen glue or `brotli`, which fixes the `Failed to construct 'TextDecoder'` crash at import time on bare React Native (Hermes). Browser and Node.js keep using the WASM provider; the public API is unchanged.
