/* eslint-disable @typescript-eslint/no-require-imports */
import { getApplicationModule, getPayModule } from "./module/index.ts";
import { installURLPolyfillIfNeeded } from "./module/url.ts";

// Polyfill TextEncode / TextDecode
import "fast-text-encoding";

// Polyfill crypto.getRandomvalues
import "react-native-get-random-values";

// Polyfill URL() and URLSearchParams, unless the runtime already has a spec-compliant one (e.g. Expo)
installURLPolyfillIfNeeded();

// Polyfill Buffer
if (typeof Buffer === "undefined") {
  global.Buffer = require("buffer").Buffer;
}

// Polyfill btoa
if (typeof btoa === "undefined") {
  global.btoa = function (str) {
    return Buffer.alloc(str.length, str, "binary").toString("base64");
  };
}

// Polyfill atob
if (typeof atob === "undefined") {
  global.atob = function (b64Encoded) {
    return Buffer.alloc(
      Buffer.from(b64Encoded, "base64").length,
      Buffer.from(b64Encoded, "base64"),
      "binary",
    ).toString("binary");
  };
}

if (typeof global?.Linking === "undefined") {
  try {
    global.Linking = require("react-native").Linking;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("react-native-compat: react-native.Linking is not available");
  }
}

if (typeof global?.Platform === "undefined") {
  try {
    global.Platform = require("react-native").Platform;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("react-native-compat: react-native.Platform is not available");
  }
}

if (typeof global?.NetInfo === "undefined") {
  try {
    global.NetInfo = require("@react-native-community/netinfo");
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("react-native-compat: @react-native-community/netinfo is not available");
  }
}

if (typeof global?.Application === "undefined") {
  try {
    const module = getApplicationModule();
    if (typeof module.getConstants === "function") {
      global.Application = {
        ...module.getConstants(),
        isAppInstalled: module.isAppInstalled,
      };
      // Batch lookup, only available in the WalletConnect native module (not expo-application).
      if (typeof module.getInstalledApps === "function") {
        global.Application.getInstalledApps = module.getInstalledApps;
      }
    } else {
      global.Application = module;
    }
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("react-native-compat: Application module is not available");
  }
}

// Set up globalThis.ReactNative.NativeModules.RNWalletConnectPay for @walletconnect/pay
try {
  const payModule = getPayModule();
  if (payModule) {
    if (typeof globalThis.ReactNative === "undefined") {
      globalThis.ReactNative = { NativeModules: {} };
    } else if (!globalThis.ReactNative.NativeModules) {
      globalThis.ReactNative.NativeModules = {};
    }
    globalThis.ReactNative.NativeModules.RNWalletConnectPay = payModule;
  }
} catch (e) {
  // Pay module not available - this is fine, it's optional
}
