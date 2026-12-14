---
"@walletconnect/react-native-compat": patch
---

Update react-native-url-polyfill to 4.0.0 so a mixed-case host is stored lowercase, and install it only when the runtime's URL is missing or incomplete (Expo's own URL is left in place). Add buffer as a direct dependency, since the polyfill no longer brings it in.
