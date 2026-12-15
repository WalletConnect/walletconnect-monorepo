---
"@walletconnect/react-native-compat": patch
---

iOS: resolve Yttrium (WalletConnect Pay) through Swift Package Manager on React Native 0.87 and later, at Yttrium 0.10.61. Older React Native versions keep the `YttriumWrapper` 0.10.59 pod. Set `WC_YTTRIUM_USE_COCOAPODS=1` before `pod install` to keep using the pod on 0.87 and later.
